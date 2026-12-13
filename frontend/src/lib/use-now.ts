import { useEffect, useState } from 'react';

/**
 * The browser's current time, refreshed every 30 seconds, so Book and Cancel disable
 * themselves once an event starts while the page is open (S6-11). Display only: the server's
 * clock has the final say (A#15).
 */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}
