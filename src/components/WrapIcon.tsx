import { useId } from 'react';
import { BookOpen, Code2, Compass, Feather, Layers } from 'lucide-react';
import type { WrapPersona } from '../types';
import velorisDefaultImg from '../assets/images/veloris-default.png';
import velorisActiveImg from '../assets/images/veloris-active.png';
import velorisWhiteBgImg from '../assets/images/for-pc-specific.png';

interface WrapIconProps {
  name: WrapPersona['iconName'];
  className?: string;
  active?: boolean;
  variant?: 'default' | 'whiteBg' | 'pcWhiteBg';
}

export function WrapIcon({
  name,
  className = 'w-4 h-4',
  active = false,
  variant = 'default',
}: WrapIconProps) {
  switch (name) {
    case 'code':
      return <Code2 className={className} aria-hidden="true" />;
    case 'feather':
      return <Feather className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'sparkles':
    default:
      if (active) {
        return (
          <img
            src={velorisActiveImg}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={`${className} object-contain select-none`}
          />
        );
      }
      if (variant === 'whiteBg') {
        return (
          <img
            src={velorisWhiteBgImg}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={`${className} object-contain select-none rounded-sm`}
          />
        );
      }
      if (variant === 'pcWhiteBg') {
        return (
          <>
            <img
              src={velorisDefaultImg}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`${className} object-contain select-none md:hidden`}
            />
            <img
              src={velorisWhiteBgImg}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`${className} object-contain select-none hidden md:block rounded-sm`}
            />
          </>
        );
      }
      return (
        <img
          src={velorisDefaultImg}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`${className} object-contain select-none`}
        />
      );
  }
}

export function VesperMark({ className = 'w-7 h-7' }: { className?: string }) {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="18" y1="0" x2="18" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill={`url(#${gradId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="rgba(255,255,255,0.34)"
        strokeWidth="1.5"
      />
      <path
        d="M10.5 12.6L18 25.4L25.5 12.6"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 12.6L18 18.6L21.5 12.6"
        stroke="rgba(255,255,255,0.58)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Custom layered Vesper Threads emblem for the sidebar header. */
export function VesperChatsMark({ className = 'w-6 h-6' }: { className?: string }) {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="3" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
      </defs>
      {/* Back secondary bubble */}
      <rect
        x="8"
        y="4"
        width="16"
        height="13"
        rx="5"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeOpacity="0.32"
        strokeWidth="1.25"
      />
      {/* Primary foreground plum glass bubble */}
      <path
        d="M4 11.5C4 8.73858 6.23858 6.5 9 6.5H17C19.7614 6.5 22 8.73858 22 11.5V16.5C22 19.2614 19.7614 21.5 17 21.5H10.8L6.2 24.4C5.55 24.8 4.7 24.33 4.7 23.56V20.65C4.25 19.86 4 18.95 4 18V11.5Z"
        fill={`url(#${gradId})`}
      />
      {/* Crisp signal bars */}
      <path
        d="M9 12.25H17M9 15.75H14"
        stroke="white"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Custom rounded drawer trigger glyph for the floating header. */
export function SidebarSlideIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="3.25"
        y="4.25"
        width="17.5"
        height="15.5"
        rx="4.75"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M9.5 4.75V19.25"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M5.75 9.25H7.25M5.75 12.25H7.25M5.75 15.25H7.25"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
