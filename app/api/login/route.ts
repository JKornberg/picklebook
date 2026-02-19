import { NextResponse } from "next/server";
import { chromium } from "playwright";
import { username, password } from "../../../credentials";

export async function POST() {
  let browser = null;
  try {
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ permissions: [] });
    await context.grantPermissions([], { origin: "https://anc.apm.activecommunities.com" });
    const page = await context.newPage();

    await page.goto(
      "https://anc.apm.activecommunities.com/seattle/reservation/search?facilityTypeIds=39%2C115&resourceType=0&equipmentQty=0",
    );

    await page.click('a:has-text("Sign In")');

    await page.fill('input[aria-label="Email address Required"]', username);
    await page.fill('input[aria-label="Password Required"]', password);

    await page.click('button:has-text("Sign in")');

    await page.waitForNavigation();

    // You are now logged in.
    // You can add logic here to scrape data or perform actions.

    return NextResponse.json({ message: "Login successful" });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Login failed" },
      { status: 500 },
    );
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
