import { useLayoutEffect, useRef } from "react";
import { dayLabel, dayLabelLong } from "@/lib/format";

interface Props {
  days: { day: string; count: number }[];
  selected: string;
  today: string;
  onSelect: (day: string) => void;
  /** Zurück zum aktuellen Spieltag, nur gesetzt, wenn ein anderer gewählt ist */
  onReset?: () => void;
}

export default function DayBar({ days, selected, today, onSelect, onReset }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const hasReset = Boolean(onReset);

  useLayoutEffect(() => {
    const list = listRef.current;
    const button = selectedRef.current;
    if (list && button) list.scrollLeft = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
  }, [selected, days, hasReset]);

  return (
    <nav className="daybar" aria-label="Spieltage">
      {onReset && (
        <button type="button" className="reset" onClick={onReset} aria-label="Zum aktuellen Spieltag">
          Aktuell
        </button>
      )}
      <div className="days" ref={listRef}>
        {days.map(({ day, count }) => (
          <button
            key={day}
            ref={day === selected ? selectedRef : undefined}
            type="button"
            aria-pressed={day === selected}
            aria-label={`${dayLabelLong(day)}, ${count} ${count === 1 ? "Spiel" : "Spiele"}`}
            onClick={() => onSelect(day)}
          >
            {day === today ? "Heute" : dayLabel(day, today)}
            <span className="count">{count}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
