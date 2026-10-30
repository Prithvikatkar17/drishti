import React from 'react';

interface DrishtiLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const DrishtiLogo: React.FC<DrishtiLogoProps> = ({
  size = 'md',
  showTagline = true,
  className = '',
}) => {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-12 h-12',
  };

  const textSizes = {
    sm: 'text-base font-bold tracking-wider',
    md: 'text-lg font-bold tracking-wider',
    lg: 'text-2xl font-extrabold tracking-widest',
  };

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      {/* Stylized Drishti Vision Aperture */}
      <div
        className={`relative ${iconSizes[size]} flex items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-purple-600 to-cyan-400 p-[1.5px] shadow-lg shadow-indigo-500/20`}
      >
        <div className="w-full h-full bg-[#0B0F19] rounded-[10px] flex items-center justify-center relative overflow-hidden group">
          {/* Subtle inner ambient glow */}
          <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500/20 via-transparent to-cyan-400/20" />
          
          {/* Vision Eye & Code Symbol */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="w-5 h-5 text-indigo-400 relative z-10 transition-transform duration-300 group-hover:scale-110"
          >
            {/* Eye Outline */}
            <path
              d="M2 12C2 12 5.636 5 12 5C18.364 5 22 12 22 12C22 12 18.364 19 12 19C5.636 19 2 12 2 12Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-90"
            />
            {/* Pupil / Code Core */}
            <circle
              cx="12"
              cy="12"
              r="3.5"
              fill="url(#drishti-glow)"
              className="animate-pulse"
            />
            {/* Code bracket tick inside iris */}
            <path
              d="M10 11L9 12L10 13M14 11L15 12L14 13"
              stroke="#080B11"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <defs>
              <linearGradient id="drishti-glow" x1="9" y1="9" x2="15" y2="15">
                <stop stopColor="#38BDF8" />
                <stop offset="1" stopColor="#818CF8" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <span className={`${textSizes[size]} text-white font-mono`}>
            DRISHTI
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border border-indigo-500/30 bg-indigo-500/10 text-indigo-400 font-sans">
            v0.1
          </span>
        </div>
        {showTagline && (
          <span className="text-[11px] text-zinc-400 tracking-tight font-medium">
            See Beyond the Code.
          </span>
        )}
      </div>
    </div>
  );
};
