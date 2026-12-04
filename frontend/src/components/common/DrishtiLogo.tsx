import React from 'react';

interface DrishtiLogoProps {
  className?: string;
}

export const DrishtiLogo: React.FC<DrishtiLogoProps> = ({ className = '' }) => {
  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div className="w-6 h-6 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center justify-center font-mono font-bold text-xs shrink-0">
        D
      </div>
      <span className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-100 font-sans">
        DRISHTI
      </span>
    </div>
  );
};
