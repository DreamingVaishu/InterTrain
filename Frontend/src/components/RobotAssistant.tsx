import React from 'react';

interface RobotAssistantProps {
  className?: string;
  size?: number;
  withLaptop?: boolean;
  thumbsUp?: boolean;
  waving?: boolean;
}

export function RobotAssistant({
  className = '',
  size = 260,
  withLaptop = false,
  thumbsUp = false,
  waving = false,
}: RobotAssistantProps) {
  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Ambient Blue Radial Glow Behind Robot */}
      <div className="absolute inset-0 rounded-full bg-blue-500/15 blur-2xl transform scale-90 pointer-events-none" />

      <svg
        viewBox="0 0 320 320"
        className="w-full h-full drop-shadow-xl overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Head & Body Gradients */}
          <linearGradient id="headWhiteGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="60%" stopColor="#EEF2F6" />
            <stop offset="100%" stopColor="#D9E2EC" />
          </linearGradient>

          <linearGradient id="visorDarkGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0B111E" />
            <stop offset="100%" stopColor="#030712" />
          </linearGradient>

          <linearGradient id="cyanEyeGlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>

          <linearGradient id="earphonesGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>

          <linearGradient id="blueAccentRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>

          <filter id="softBlueGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* --- ROBOT CHEST & TORSO --- */}
        <g id="torso">
          {/* Shoulders */}
          <path
            d="M80 260 C80 235, 110 225, 160 225 C210 225, 240 235, 240 260 L260 320 L60 320 Z"
            fill="url(#headWhiteGrad)"
            stroke="#CBD5E1"
            strokeWidth="2"
          />
          {/* Left Arm Socket */}
          <ellipse cx="65" cy="275" rx="18" ry="24" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="65" cy="275" r="8" fill="#2563EB" opacity="0.85" />

          {/* Right Arm Socket */}
          <ellipse cx="255" cy="275" rx="18" ry="24" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="255" cy="275" r="8" fill="#2563EB" opacity="0.85" />

          {/* Chest Center Plate */}
          <path
            d="M115 250 Q160 258 205 250 L200 310 Q160 316 120 310 Z"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.5"
          />

          {/* InterTrain Logo on Chest */}
          <g transform="translate(160, 275) scale(0.85)">
            <rect x="-35" y="-12" width="70" height="24" rx="12" fill="#0F172A" />
            {/* Mortarboard icon */}
            <path
              d="M-22 -2 L-14 -6 L-6 -2 L-14 2 Z"
              fill="#38BDF8"
            />
            <path
              d="M-20 0 L-20 4 C-17 6 -11 6 -8 4 L-8 0"
              stroke="#38BDF8"
              strokeWidth="1.2"
              fill="none"
            />
            <text
              x="-4"
              y="4"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="bold"
              fontFamily="sans-serif"
            >
              InterTrain
            </text>
          </g>

          {/* Collar / Neck joint */}
          <rect x="135" y="210" width="50" height="20" rx="8" fill="#64748B" />
          <line x1="140" y1="216" x2="180" y2="216" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="140" y1="222" x2="180" y2="222" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* --- ROBOT HEAD & EARS --- */}
        <g id="head" className={withLaptop ? 'animate-robot-head-work' : undefined}>
          {/* Left Ear / Headphone Cup */}
          <g id="left-ear">
            <rect x="36" y="115" width="22" height="60" rx="10" fill="url(#earphonesGrad)" stroke="#94A3B8" strokeWidth="1.5" />
            <circle cx="47" cy="145" r="16" fill="#0B111E" />
            <circle cx="47" cy="145" r="11" fill="none" stroke="url(#blueAccentRing)" strokeWidth="3" filter="url(#softBlueGlow)" />
            <circle cx="47" cy="145" r="5" fill="#38BDF8" />
          </g>

          {/* Right Ear / Headphone Cup */}
          <g id="right-ear">
            <rect x="262" y="115" width="22" height="60" rx="10" fill="url(#earphonesGrad)" stroke="#94A3B8" strokeWidth="1.5" />
            <circle cx="273" cy="145" r="16" fill="#0B111E" />
            <circle cx="273" cy="145" r="11" fill="none" stroke="url(#blueAccentRing)" strokeWidth="3" filter="url(#softBlueGlow)" />
            <circle cx="273" cy="145" r="5" fill="#38BDF8" />
          </g>

          {/* Headphone Band Arch over head */}
          <path
            d="M48 125 C48 45, 272 45, 272 125"
            fill="none"
            stroke="url(#earphonesGrad)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M80 72 C120 54, 200 54, 240 72"
            fill="none"
            stroke="#2563EB"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity="0.9"
          />

          {/* Main White Helmet Shell */}
          <rect
            x="52"
            y="70"
            width="216"
            height="150"
            rx="64"
            fill="url(#headWhiteGrad)"
            stroke="#CBD5E1"
            strokeWidth="2.5"
          />

          {/* Sleek Dark Face Visor Screen */}
          <rect
            x="76"
            y="95"
            width="168"
            height="100"
            rx="42"
            fill="url(#visorDarkGrad)"
            stroke="#1E293B"
            strokeWidth="2"
          />

          {/* Visor Glass Highlight reflection */}
          <path
            d="M92 110 C120 100, 180 100, 228 112 C210 106, 110 106, 92 110 Z"
            fill="#FFFFFF"
            opacity="0.25"
          />

          {/* --- FRIENDLY GLOWING BLUE EYES --- */}
          <g
            id="eyes"
            filter="url(#softBlueGlow)"
            className={withLaptop || waving ? 'animate-robot-blink' : undefined}
          >
            {/* Left Eye - Arching Happy Eye */}
            <path
              d="M104 148 C104 133, 136 133, 136 148 C136 153, 104 153, 104 148 Z"
              fill="url(#cyanEyeGlow)"
            />
            <ellipse cx="120" cy="142" rx="14" ry="9" fill="#38BDF8" />
            <circle cx="123" cy="140" r="3.5" fill="#FFFFFF" opacity="0.9" />

            {/* Right Eye - Arching Happy Eye */}
            <path
              d="M184 148 C184 133, 216 133, 216 148 C216 153, 184 153, 184 148 Z"
              fill="url(#cyanEyeGlow)"
            />
            <ellipse cx="200" cy="142" rx="14" ry="9" fill="#38BDF8" />
            <circle cx="203" cy="140" r="3.5" fill="#FFFFFF" opacity="0.9" />
          </g>

          {/* Subtle Cute Robot Smile */}
          <path
            d="M150 166 Q160 173 170 166"
            stroke="#38BDF8"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
            filter="url(#softBlueGlow)"
            opacity="0.85"
          />

          {/* Cheek blush dots */}
          <circle cx="98" cy="156" r="4.5" fill="#0284C7" opacity="0.3" filter="url(#softBlueGlow)" />
          <circle cx="222" cy="156" r="4.5" fill="#0284C7" opacity="0.3" filter="url(#softBlueGlow)" />
        </g>

        {/* --- OPTIONAL LAPTOP IN FRONT OF ROBOT --- */}
        {withLaptop && (
          <g id="laptop-group" transform="translate(0, 20)">
            {/* Floating holographic code glyphs rising gently above the laptop */}
            <g className="animate-robot-code-float-1" filter="url(#softBlueGlow)">
              <text
                x="96"
                y="224"
                fill="#0284C7"
                fontSize="11"
                fontWeight="bold"
                fontFamily="monospace"
              >
                &lt;/&gt;
              </text>
            </g>
            <g className="animate-robot-code-float-2" filter="url(#softBlueGlow)">
              <text
                x="208"
                y="224"
                fill="#2563EB"
                fontSize="11"
                fontWeight="bold"
                fontFamily="monospace"
              >
                {'{ }'}
              </text>
            </g>

            {/* Soft shadow underneath laptop */}
            <ellipse cx="160" cy="305" rx="100" ry="12" fill="#000000" opacity="0.2" filter="url(#softBlueGlow)" />

            {/* Subtle cyan screen-glow halo behind laptop */}
            <ellipse cx="160" cy="242" rx="64" ry="8" fill="#38BDF8" opacity="0.24" filter="url(#softBlueGlow)" />

            {/* Connected white-and-blue robot forearms reaching onto keyboard */}
            <path
              d="M65 256 Q62 276 78 286"
              stroke="#CBD5E1"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M65 256 Q62 276 78 286"
              stroke="#FFFFFF"
              strokeWidth="9"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M65 256 Q62 276 78 286"
              stroke="#2563EB"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />

            <path
              d="M255 256 Q258 276 242 286"
              stroke="#CBD5E1"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M255 256 Q258 276 242 286"
              stroke="#FFFFFF"
              strokeWidth="9"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M255 256 Q258 276 242 286"
              stroke="#2563EB"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />

            {/* Laptop Base / Bottom edge */}
            <path
              d="M70 295 L250 295 L240 305 L80 305 Z"
              fill="#334155"
              stroke="#475569"
              strokeWidth="1.5"
            />

            {/* Laptop Screen Lid (Back facing viewer) */}
            <path
              d="M95 240 L225 240 L238 296 L82 296 Z"
              fill="url(#visorDarkGrad)"
              stroke="#475569"
              strokeWidth="1.8"
            />

            {/* Glowing screen rim line */}
            <line
              x1="98"
              y1="241.5"
              x2="222"
              y2="241.5"
              stroke="#38BDF8"
              strokeWidth="1.5"
              opacity="0.7"
              filter="url(#softBlueGlow)"
            />

            {/* Subtle Metallic Highlight on Lid */}
            <path
              d="M100 244 L220 244 L212 254 L108 254 Z"
              fill="#FFFFFF"
              opacity="0.08"
            />

            {/* InterTrain Logo Badge on Laptop Lid */}
            <g transform="translate(160, 268) scale(0.9)">
              <rect x="-38" y="-12" width="76" height="22" rx="6" fill="#1E293B" stroke="#38BDF8" strokeWidth="1" />
              {/* Mortarboard icon */}
              <path
                d="M-28 -1 L-22 -4 L-16 -1 L-22 2 Z"
                fill="#38BDF8"
              />
              <path
                d="M-26 0.5 L-26 3.5 C-24 5 -20 5 -18 3.5 L-18 0.5"
                stroke="#38BDF8"
                strokeWidth="1"
                fill="none"
              />
              <text
                x="-12"
                y="3.5"
                fill="#FFFFFF"
                fontSize="8"
                fontWeight="bold"
                fontFamily="sans-serif"
                letterSpacing="0.3"
              >
                InterTrain
              </text>
            </g>

            {/* Animated Typing Robot Hands */}
            {/* Left Typing Hand */}
            <g className="animate-robot-type-left">
              <ellipse cx="82" cy="286" rx="12" ry="8" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.5" transform="rotate(-15 82 286)" />
              <circle cx="82" cy="286" r="4" fill="#38BDF8" opacity="0.85" filter="url(#softBlueGlow)" />
            </g>

            {/* Right Typing Hand */}
            <g className="animate-robot-type-right">
              <ellipse cx="238" cy="286" rx="12" ry="8" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.5" transform="rotate(15 238 286)" />
              <circle cx="238" cy="286" r="4" fill="#38BDF8" opacity="0.85" filter="url(#softBlueGlow)" />
            </g>
          </g>
        )}

        {/* --- OPTIONAL THUMBS UP ARM --- */}
        {thumbsUp && (
          <g id="thumbs-up-arm">
            {/* Upper arm curved upward */}
            <path
              d="M250 270 Q285 240 278 185"
              stroke="#E2E8F0"
              strokeWidth="15"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M250 270 Q285 240 278 185"
              stroke="#2563EB"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
            />
            {/* Elbow joint accent */}
            <circle cx="274" cy="230" r="7" fill="#0B111E" stroke="#38BDF8" strokeWidth="2" />

            {/* Hand with Thumbs Up at (278, 175) */}
            <g transform="translate(278, 175)">
              {/* Fist */}
              <rect x="-9" y="-6" width="18" height="20" rx="7" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.5" />
              {/* Finger lines */}
              <line x1="-5" y1="0" x2="5" y2="0" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="-5" y1="5" x2="5" y2="5" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />
              {/* Thumb pointing up */}
              <path
                d="M-2 -5 L0 -24 Q2 -27 6 -24 L8 -5 Z"
                fill="#FFFFFF"
                stroke="#94A3B8"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {/* Glowing blue accent on thumb */}
              <circle cx="3" cy="-18" r="2.5" fill="#38BDF8" filter="url(#softBlueGlow)" />
            </g>
          </g>
        )}

        {/* --- OPTIONAL WAVING GREETING ARM --- */}
        {waving && (
          <g id="waving-arm">
            {/* Upper arm extending from left shoulder socket (62, 272) to elbow (20, 236) */}
            <path
              d="M62 272 Q38 260 20 236"
              stroke="#CBD5E1"
              strokeWidth="18"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M62 272 Q38 260 20 236"
              stroke="#F8FAFC"
              strokeWidth="14"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M62 272 Q38 260 20 236"
              stroke="#2563EB"
              strokeWidth="6.5"
              strokeLinecap="round"
              fill="none"
            />

            {/* Animated forearm + open palm pivoting naturally at the elbow */}
            <g className="animate-robot-wave">
              {/* Forearm from elbow (20, 236) to wrist (10, 180) */}
              <path
                d="M20 236 Q10 208 10 180"
                stroke="#CBD5E1"
                strokeWidth="17"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M20 236 Q10 208 10 180"
                stroke="#FFFFFF"
                strokeWidth="13.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M20 236 Q10 208 10 180"
                stroke="#2563EB"
                strokeWidth="6"
                strokeLinecap="round"
                fill="none"
              />

              {/* Wrist Cuff */}
              <rect
                x="1"
                y="174"
                width="18"
                height="7"
                rx="3.5"
                fill="#0B111E"
                stroke="#94A3B8"
                strokeWidth="1.2"
              />

              {/* Articulated Waving Robotic Hand centered around (10, 158) */}
              <g transform="translate(10, 156)">
                {/* Fingers (pinky -> index) */}
                <rect x="-12" y="-16" width="5.2" height="14" rx="2.6" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.3" transform="rotate(-10 -9 -9)" />
                <rect x="-6" y="-21" width="5.5" height="18" rx="2.75" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.3" transform="rotate(-3 -3 -12)" />
                <rect x="0.5" y="-22" width="5.5" height="19" rx="2.75" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.3" transform="rotate(3 3 -12)" />
                <rect x="7" y="-17" width="5.2" height="15" rx="2.6" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.3" transform="rotate(10 9 -9)" />
                {/* Thumb */}
                <rect x="9.5" y="-4" width="12" height="5.5" rx="2.75" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.3" transform="rotate(-32 10 -1)" />

                {/* Palm */}
                <rect x="-11.5" y="-7" width="23" height="22" rx="9" fill="url(#headWhiteGrad)" stroke="#94A3B8" strokeWidth="1.6" />
                {/* Glowing cyan palm core */}
                <circle cx="0" cy="4" r="4.5" fill="#0B111E" />
                <circle cx="0" cy="4" r="3" fill="#38BDF8" filter="url(#softBlueGlow)" />

                {/* Subtle cyan wave motion arcs */}
                <g className="animate-robot-wave-arcs" filter="url(#softBlueGlow)">
                  <path
                    d="M-19 -14 Q-22 -22 -14 -27"
                    stroke="#38BDF8"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path
                    d="M-24 -10 Q-28 -22 -18 -31"
                    stroke="#38BDF8"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    fill="none"
                    opacity="0.7"
                  />
                </g>
              </g>
            </g>

            {/* Glowing elbow joint */}
            <circle cx="20" cy="236" r="7.5" fill="#0B111E" stroke="#38BDF8" strokeWidth="2" />
            <circle cx="20" cy="236" r="2.8" fill="#38BDF8" />
          </g>
        )}
      </svg>
    </div>
  );
}

