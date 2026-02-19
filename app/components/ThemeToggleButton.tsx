"use client";

import { useTheme } from './ThemeProvider';

export function ThemeToggleButton() {
  const { darkMode, toggleDarkMode } = useTheme();

  return (
    <label htmlFor="darkModeToggle" className="flex items-center cursor-pointer">
      <div className="relative">
        <input
          type="checkbox"
          id="darkModeToggle"
          className="sr-only peer"
          checked={darkMode}
          onChange={toggleDarkMode}
        />
        <div className="block bg-gray-300 dark:bg-gray-600 w-14 h-8 rounded-full peer-checked:bg-indigo-600"></div>
        <div className="dot absolute left-1 top-1 bg-white w-6 h-6 rounded-full transition-transform peer-checked:translate-x-6 flex items-center justify-center">
          <span className="text-sm">{darkMode ? '🌙' : '☀️'}</span>
        </div>
      </div>
    </label>
  );
}
