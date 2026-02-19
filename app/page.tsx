"use client";

import Image from "next/image";
import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";
import type { Session } from '@supabase/supabase-js';
import { ThemeToggleButton } from "./components/ThemeToggleButton";

// --- TYPE DEFINITIONS ---
interface Availability {
  starts_at: string;
  ends_at: string;
}

interface Court {
  id: number;
  name: string;
  court_availability: Availability[];
}

interface Profile {
  id: string;
  role: string;
}

interface AggregatedSlot {
  courtName: string;
  startsAt: string;
  endsAt: string;
}

type AvailabilityMap = Record<string, AggregatedSlot[]>;


export default function Home() {
  // --- STATE MANAGEMENT ---
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [scraping, setScraping] = useState(false);
  const [courts, setCourts] = useState<Court[]>([]);
  const [fetchError, setFetchError] = useState("");
  const [selectedCourts, setSelectedCourts] = useState<string[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // State for the new calendar view
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewingDate, setViewingDate] = useState<string | null>(null);


  // --- DATA FETCHING & SIDE EFFECTS ---
  useEffect(() => {
    // Session and profile fetching
    const fetchSessionAndProfile = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setSession(session);
      if (session) fetchProfile(session.user.id);
    };
    fetchSessionAndProfile();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchProfile(session.user.id);
      else setProfile(null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // Close dropdown on outside click
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    // Fetch court data on mount
    const fetchCourts = async () => {
      const { data, error } = await supabase.from('courts').select(`id, name, court_availability (starts_at, ends_at)`);
      if (error) {
        setFetchError("Could not fetch court data.");
        setCourts([]);
        console.error(error);
      } else {
        setCourts(data as Court[]);
        setSelectedCourts(data.map(c => c.name)); // Select all by default
        setFetchError("");
      }
    };
    fetchCourts();
  }, []);

  // --- DATA AGGREGATION FOR CALENDAR ---
  const aggregatedAvailability = useMemo<AvailabilityMap>(() => {
    const map: AvailabilityMap = {};
    const filteredCourts = courts.filter(court => selectedCourts.includes(court.name));

    for (const court of filteredCourts) {
      for (const avail of court.court_availability) {
        const dateKey = avail.starts_at.split('T')[0]; // YYYY-MM-DD
        if (!map[dateKey]) {
          map[dateKey] = [];
        }
        map[dateKey].push({
          courtName: court.name,
          startsAt: avail.starts_at,
          endsAt: avail.ends_at,
        });
      }
    }
    // Sort slots by start time
    for (const dateKey in map) {
        map[dateKey].sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    }
    return map;
  }, [courts, selectedCourts]);


  // --- HANDLER FUNCTIONS ---
  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase.from('profiles').select('id, role').eq('id', userId).single();
    if (error) {
      console.error('Error fetching profile:', error);
      setProfile(null);
    } else {
      setProfile(data as Profile);
    }
  };
  
  const handleScrape = async () => {
    setScraping(true);
    setMessage("");
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setMessage("You must be logged in to perform this action.");
      setScraping(false);
      return;
    }
    try {
      const response = await fetch("/api/scrape", { method: "POST", headers: { 'Authorization': `Bearer ${session.access_token}` } });
      const data = await response.json();
      setMessage(response.ok ? data.message : (data.error || "Scraping failed."));
    } catch (error) {
      setMessage("An unexpected error occurred during scraping.");
    } finally {
      setScraping(false);
    }
  };

  const handleLogout = () => supabase.auth.signOut();
  const handleCourtSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const courtName = event.target.value;
    setSelectedCourts(prev => prev.includes(courtName) ? prev.filter(name => name !== courtName) : [...prev, courtName]);
  };
  const changeMonth = (amount: number) => {
    setCurrentDate(prevDate => {
      const newDate = new Date(prevDate);
      newDate.setMonth(newDate.getMonth() + amount);
      return newDate;
    });
  };

  
  // --- RENDER FUNCTIONS ---

  const renderCalendar = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = [];

    // Blank days for grid alignment
    for (let i = 0; i < firstDayOfMonth; i++) {
      days.push(<div key={`blank-${i}`} className="border rounded-md p-2 h-24"></div>);
    }

    // Actual days
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const hasAvailability = !!aggregatedAvailability[dateKey];
      const isToday = new Date().toDateString() === new Date(year, month, day).toDateString();

      days.push(
        <div 
          key={dateKey} 
          onClick={() => hasAvailability && setViewingDate(dateKey)}
          className={`border rounded-md p-2 h-24 flex flex-col justify-between relative
            ${hasAvailability ? 'bg-green-100 dark:bg-green-900 cursor-pointer hover:bg-green-200 dark:hover:bg-green-800' : 'bg-white dark:bg-gray-800'}
            ${isToday ? 'border-2 border-indigo-500' : 'border-gray-200 dark:border-gray-700'}
          `}
        >
          <span className="font-semibold text-gray-800 dark:text-gray-200">{day}</span>
          {hasAvailability && (
             <span className="text-xs text-green-700 dark:text-green-300 self-end">{aggregatedAvailability[dateKey].length} slots</span>
          )}
        </div>
      );
    }

    return (
      <div className="w-full max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-4">
          <button onClick={() => changeMonth(-1)} className="px-4 py-2 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-600">&lt; Prev</button>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{currentDate.toLocaleString('default', { month: 'long' })} {year}</h2>
          <button onClick={() => changeMonth(1)} className="px-4 py-2 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-600">Next &gt;</button>
        </div>
        <div className="grid grid-cols-7 gap-2 text-center font-bold text-gray-600 dark:text-gray-400 mb-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div key={day}>{day}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {days}
        </div>
      </div>
    );
  };
  
  const renderAvailabilityModal = () => {
    if (!viewingDate || !aggregatedAvailability[viewingDate]) return null;

    const slots = aggregatedAvailability[viewingDate];
    const date = new Date(viewingDate + 'T00:00:00'); // Ensure correct date object for formatting

    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-lg max-h-[90vh] flex flex-col">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">
              Available Times for {date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </h3>
            <button onClick={() => setViewingDate(null)} className="text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200">&times;</button>
          </div>
          <ul className="overflow-y-auto divide-y divide-gray-200 dark:divide-gray-700">
            {slots.map((slot, index) => (
              <li key={index} className="py-3 flex justify-between items-center">
                <span className="text-gray-800 dark:text-gray-200 font-semibold">{slot.courtName}</span>
                <span className="text-gray-600 dark:text-gray-400">
                  {new Date(slot.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(slot.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  };


  return (
    <main className="flex min-h-screen flex-col items-center bg-gray-100 dark:bg-gray-900 p-8 transition-colors duration-300">
      <div className="absolute top-4 right-4 flex items-center gap-4">
        <ThemeToggleButton />
        {session ? (
          <div className="flex items-center gap-4">
            {profile && profile.role === 'admin' && <span className="rounded-md bg-red-100 px-2 py-1 text-sm font-semibold text-red-800">Admin</span>}
            <span className="text-gray-700 dark:text-gray-300">{session.user.email}</span>
            <button onClick={handleLogout} className="rounded-md bg-red-500 px-4 py-2 font-semibold text-white hover:bg-red-600">Logout</button>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <a href="/login" className="rounded-md bg-blue-500 px-4 py-2 font-semibold text-white hover:bg-blue-600">Login</a>
            <a href="/signup" className="rounded-md bg-gray-200 px-4 py-2 font-semibold text-gray-800 hover:bg-gray-300">Sign Up</a>
          </div>
        )}
      </div>

      {/* --- HEADER --- */}
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-gray-800 p-8 shadow-md mb-8">
        <div className="flex flex-col items-center text-center">
          <Image src="/globe.svg" alt="Pickleball" width={80} height={80} className="mb-4" />
          <h1 className="mb-4 text-4xl font-bold text-gray-900 dark:text-white">🏓 Pickleball Court Booker</h1>
          <p className="mb-8 text-lg text-gray-600 dark:text-gray-300">Book pickleball courts in Seattle with ease.</p>
          {profile?.role === 'admin' && (
            <button onClick={handleScrape} disabled={scraping} className="w-full rounded-md bg-green-500 py-3 text-lg font-semibold text-white hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-opacity-50 disabled:opacity-50">
              {scraping ? "Gathering..." : "Gather Data"}
            </button>
          )}
          {message && <p className="mt-4 text-gray-600 dark:text-gray-400">{message}</p>}
        </div>
      </div>

      {fetchError && <p className="mt-4 text-red-500">{fetchError}</p>}
      
      {/* --- COURT SELECTOR --- */}
      {courts.length > 0 && (
        <div ref={dropdownRef} className="w-full max-w-md rounded-lg bg-white dark:bg-gray-800 p-8 shadow-md mb-8 relative">
          <h2 className="text-2xl font-bold mb-4 text-gray-900 dark:text-white">Select Courts</h2>
          <button onClick={() => setDropdownOpen(!dropdownOpen)} className="w-full text-left rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-4 py-2 text-gray-900 dark:text-white">
            {selectedCourts.length} court(s) selected
          </button>
          {dropdownOpen && (
            <div className="absolute top-full left-0 mt-2 w-full rounded-md shadow-lg bg-white dark:bg-gray-700 ring-1 ring-black ring-opacity-5 z-10">
              <div className="grid grid-cols-2 gap-4 p-4">
                {courts.map(court => (
                  <div key={court.name} className="flex items-center">
                    <input type="checkbox" id={court.name} value={court.name} checked={selectedCourts.includes(court.name)} onChange={handleCourtSelection} className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500" />
                    <label htmlFor={court.name} className="ml-2 block text-sm text-gray-900 dark:text-gray-200">{court.name}</label>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- CALENDAR VIEW --- */}
      {renderCalendar()}

      {/* --- MODAL --- */}
      {renderAvailabilityModal()}

    </main>
  );
}
