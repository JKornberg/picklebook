import { NextRequest, NextResponse } from "next/server";
import { chromium, BrowserContext } from "playwright";
import { createClient } from '@supabase/supabase-js';

async function scrapeCourtData(context: BrowserContext, searchUrl: string, courtIndex: number) {
  const page = await context.newPage();
  try {
    await page.goto(searchUrl);
    await page.waitForSelector('button.item-searched-actual__reserve-button:has-text("Reserve now")');

    const buttons = page.locator('button.item-searched-actual__reserve-button:has-text("Reserve now")');
    await buttons.nth(courtIndex).click();
    
    await page.waitForNavigation();

    // Click "Check Availability"
    await page.click('button[data-qa-id="reservation-facilitydetailactual-process-btn"]');

    // Wait for the calendar to be visible
    await page.waitForSelector("table.an-calendar-table");

    // Scrape the court name
    const courtNameElement = await page.locator("h1.facility-detail-actual__head-name span");
    const courtName = await courtNameElement.innerText();

    const availableDays = await page.locator("div.calendar-cell--available").all();
    const schedule = [];

    for (const day of availableDays) {
      const dayLabel = await day.getAttribute("aria-label");
      const dateMatch = dayLabel?.match(/^(\w+\s\d+,\s\d+)/);
      const date = dateMatch ? dateMatch[0] : "Unknown Date";

      const timeRanges: string[] = [];
      const visibleSlots = await day.locator(".timeslot-text").all();
      for (const slot of visibleSlots) {
        timeRanges.push(await slot.innerText());
      }

      const moreLink = day.locator("a.more-link");
      if (await moreLink.count() > 0) {
        await moreLink.hover();
        await page.waitForSelector("div.menu-option-item", { state: 'visible', timeout: 5000 }).catch(() => {});

        const popupSlots = await page.locator("div.menu-option-item").all();
        for (const slot of popupSlots) {
          const timeText = await slot.innerText();
          if (!timeRanges.includes(timeText)) {
            timeRanges.push(timeText);
          }
        }
      }
      
      if (timeRanges.length > 0) {
        schedule.push({ date, timeRanges });
      }
    }

    return { courtName, schedule };
  } finally {
    await page.close();
  }
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "Supabase environment variables are not set." }, { status: 500 });
  }

  const authHeader = request.headers.get('Authorization');
  const token = authHeader?.split(' ')[1];

  if (!token) {
    return NextResponse.json({ error: 'Unauthorized: No token provided' }, { status: 401 });
  }

  // Create a temporary client to validate the token
  const tempSupabase = createClient(supabaseUrl, supabaseAnonKey);
  const { data: { user }, error: userError } = await tempSupabase.auth.getUser(token);

  if (userError || !user) {
    return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
  }

  // Create a new client authenticated as the user
  const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    }
  });
  
  let browser = null;
  try {
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ permissions: [] });
    await context.grantPermissions([], { origin: "https://anc.apm.activecommunities.com" });
    
    const searchUrl = "https://anc.apm.activecommunities.com/seattle/reservation/search?attendee=1&resourceType=0&equipmentQty=1&eventDateAndTime=%257B%2522fullDayBooking%2522%3Afalse%2C%2522eventDates%2522%3A%255B%25222026-02-17%2522%255D%2C%2522startTime%2522%3A%252200%3A00%3A00%2522%2C%2522endTime%2522%3A%252223%3A30%3A00%2522%2C%2522hoursPerDay%2522%3A1%2C%2522isHoursPerDay%2522%3Atrue%257D&facilityEventTypeIds=110";
    
    const page = await context.newPage();
    await page.goto(searchUrl);
    await page.waitForSelector('button.item-searched-actual__reserve-button:has-text("Reserve now")');

    const reserveButtons = page.locator('button.item-searched-actual__reserve-button:has-text("Reserve now")');
    const count = await reserveButtons.count();
    const limit = count;
    await page.close();

    const scrapePromises = [];
    for (let i = 0; i < limit; i++) {
      scrapePromises.push(scrapeCourtData(context, searchUrl, i));
    }

    const allCourtsScrapedData = await Promise.all(scrapePromises);

    // --- Save to Supabase ---
    for (const courtData of allCourtsScrapedData) {
      if (!courtData) continue;

      const { data: court, error: courtError } = await supabaseUserClient
        .from('courts')
        .upsert({ name: courtData.courtName }, { onConflict: 'name' })
        .select()
        .single();

      if (courtError) throw courtError;
      if (!court) throw new Error(`Court not found or created: ${courtData.courtName}`);

      await supabaseUserClient.from('court_availability').delete().eq('court_id', court.id);

      const availabilityRecords = [];
      for (const day of courtData.schedule) {
        const dateStr = day.date;
        for (const timeRange of day.timeRanges) {
          const [startStr, endStr] = timeRange.split(' - ');
          if (startStr && endStr) {
            const starts_at = new Date(`${dateStr} ${startStr}`).toISOString();
            const ends_at = new Date(`${dateStr} ${endStr}`).toISOString();
            availabilityRecords.push({ court_id: court.id, starts_at, ends_at });
          }
        }
      }

      if (availabilityRecords.length > 0) {
        const { error: availError } = await supabaseUserClient.from('court_availability').insert(availabilityRecords);
        if (availError) throw availError;
      }
    }

    return NextResponse.json({ message: "Scraping complete. Data saved to Supabase." });

  } catch (error) {
    console.error(error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json({ error: "Scraping and database operation failed", details: errorMessage }, { status: 500 });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
