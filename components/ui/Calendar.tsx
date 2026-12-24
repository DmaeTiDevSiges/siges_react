import React, { useState, useEffect } from 'react';

interface CalendarProps {
    value?: string; // YYYY-MM-DD
    onChange: (date: string) => void;
    rangeStart?: string;
    rangeEnd?: string;
    className?: string;
    /** Linhas mais baixas, conforme a altura da tela (modais no celular). */
    compact?: boolean;
}

export const Calendar: React.FC<CalendarProps> = ({ value, onChange, rangeStart, rangeEnd, className, compact = false }) => {
    // Current view state (Year/Month)
    // Default to value provided, or current date
    const [viewDate, setViewDate] = useState(() => {
        if (value) {
            const [y, m, d] = value.split('-').map(Number);
            return new Date(y, m - 1, d);
        }
        return new Date();
    });

    useEffect(() => {
        if (value) {
            const [y, m, d] = value.split('-').map(Number);
            setViewDate(new Date(y, m - 1, d));
        }
    }, [value]);

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth(); // 0-11

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfMonth = new Date(year, month, 1).getDay(); // 0 (Sun) to 6 (Sat)

    const monthNames = [
        "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
        "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];

    const weekDays = ["D", "S", "T", "Q", "Q", "S", "S"];

    const handlePrevMonth = () => {
        setViewDate(new Date(year, month - 1, 1));
    };

    const handleNextMonth = () => {
        setViewDate(new Date(year, month + 1, 1));
    };

    const handleDateClick = (day: number) => {
        const mm = String(month + 1).padStart(2, '0');
        const dd = String(day).padStart(2, '0');
        const dateStr = `${year}-${mm}-${dd}`;
        onChange(dateStr);
    };

    // Helper: Compare YYYY-MM-DD strings
    const toDateStr = (y: number, m: number, d: number) => {
        return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    };

    const isToday = (day: number) => {
        const today = new Date();
        return (
            day === today.getDate() &&
            month === today.getMonth() &&
            year === today.getFullYear()
        );
    };

    const isSelected = (day: number) => {
        if (!value) return false;
        return value === toDateStr(year, month, day);
    };

    const isInRange = (day: number) => {
        if (!rangeStart || !rangeEnd) return false;
        const current = toDateStr(year, month, day);
        return current >= rangeStart && current <= rangeEnd;
    };

    const isRangeStart = (day: number) => {
        if (!rangeStart) return false;
        return rangeStart === toDateStr(year, month, day);
    };

    const isRangeEnd = (day: number) => {
        if (!rangeEnd) return false;
        return rangeEnd === toDateStr(year, month, day);
    };

    return (
        <div className={`flex flex-col select-none ${className || ''}`}>
            {/* Header */}
            <div className={`flex items-center justify-between ${compact ? 'mb-1' : 'mb-4'} px-2`}>
                <button aria-label="Mês anterior"
                    onClick={handlePrevMonth}
                    className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 transition-colors active:scale-90"
                >
                    <span className="material-symbols-outlined text-xl">chevron_left</span>
                </button>
                <div className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-wider">
                    {monthNames[month]} <span className="text-slate-400 font-normal ml-1">{year}</span>
                </div>
                <button aria-label="Próximo mês"
                    onClick={handleNextMonth}
                    className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 transition-colors active:scale-90"
                >
                    <span className="material-symbols-outlined text-xl">chevron_right</span>
                </button>
            </div>

            {/* Grid: a faixa do período é o fundo da própria célula (nada passa da coluna) */}
            <div className={`grid grid-cols-7 gap-x-0 ${compact ? 'gap-y-0.5' : 'gap-y-1'} text-center`}>
                {/* Weekdays */}
                {weekDays.map((d, i) => (
                    <div key={i} className={`text-[10px] font-bold text-slate-400 uppercase tracking-wide ${compact ? 'py-1' : 'py-2'}`}>
                        {d}
                    </div>
                ))}

                {/* Empty slots */}
                {Array.from({ length: firstDayOfMonth }).map((_, i) => (
                    <div key={`empty-${i}`} />
                ))}

                {/* Days */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day = i + 1;
                    const column = (firstDayOfMonth + i) % 7;
                    const selected = isSelected(day);
                    const inRange = isInRange(day);
                    const rangeS = isRangeStart(day);
                    const rangeE = isRangeEnd(day);
                    const today = isToday(day);
                    const hasBand = inRange && !!rangeStart && !!rangeEnd && rangeStart !== rangeEnd;
                    const bandLeft = rangeS || column === 0 || day === 1;
                    const bandRight = rangeE || column === 6 || day === daysInMonth;

                    return (
                        <div
                            key={day}
                            className={`relative min-w-0 ${hasBand ? 'bg-primary/10' : ''} ${hasBand && bandLeft ? 'rounded-l-lg' : ''} ${hasBand && bandRight ? 'rounded-r-lg' : ''}`}
                        >
                            <button
                                onClick={() => handleDateClick(day)}
                                className={`
                                    relative ${compact ? 'h-8 [@media(max-height:640px)]:h-7 [@media(min-height:760px)]:h-9' : 'h-9'} w-full rounded-lg flex items-center justify-center text-xs font-bold transition-all
                                    ${selected || rangeS || rangeE
                                        ? 'bg-primary text-white shadow-md shadow-primary/30 z-10'
                                        : inRange
                                            ? 'text-primary'
                                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                    }
                                    ${today && !selected && !inRange ? 'ring-1 ring-primary/50 text-primary' : ''}
                                `}
                            >
                                <span className="relative z-20">{day}</span>
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
