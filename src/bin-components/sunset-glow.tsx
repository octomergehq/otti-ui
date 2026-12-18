/**
 * SunsetGlow Component
 *
 * Creates a "space station horizon" effect using overlapping
 * radial gradients with pulsating animations. Only the top portions of the
 * circular glows are visible, creating a curved light effect.
 *
 * This component should be placed inside a relative container and will
 * position itself at the bottom of that container.
 */

export function SunsetGlow({ withGlow }: { withGlow: boolean }) {
  // Initial transform style - the CSS animations will take over
  const initialTransform = { transform: "translate3d(-50%, 0, 0)" };

  // Radial gradient for the filled layers
  const filledGradient = "radial-gradient(100% 100% at 50.02% 0.1%, #E0E7FF 0%, #818CF8 18.9%, #312E81 41.9%)";

  return (
    <div className="absolute inset-x-0 bottom-0 pointer-events-none z-10">
      {/* Glow blur layer - the soft ambient glow */}
      {withGlow && (
        <div
          id="sunset_glow__blur"
          className="sunset_glow__wave h-[750px] absolute left-1/2 top-[100%] opacity-0 hidden dark:block"
          style={{
            ...initialTransform,
            background: filledGradient,
            filter: "blur(60px)",
          }}
        />
      )}

      {/* Base layer - solid filled gradient (innermost, smallest) */}
      <div
        id="sunset_glow__base"
        className="sunset_glow__wave absolute left-1/2 top-[100%]"
        style={{
          ...initialTransform,
          background: filledGradient,
          height: "750px",
          // width: "100%",
          // minWidth: "100vw",
        }}
      />

      {/* Wave 1 - slightly larger */}
      <div
        id="sunset_glow__wave1"
        className="sunset_glow__wave absolute left-1/2 top-[100%] opacity-20"
        style={{
          ...initialTransform,
          background: filledGradient,
          height: "825px",
          // width: "110%",
          // minWidth: "110vw",
        }}
      />

      {/* Wave 2 - larger still */}
      <div
        id="sunset_glow__wave2"
        className="sunset_glow__wave absolute left-1/2 top-[100%] opacity-10"
        style={{
          ...initialTransform,
          background: filledGradient,
          height: "900px",
          // width: "120%",
          // minWidth: "120vw",
        }}
      />

      {/* Wave 3 - outermost, largest (border only) */}
      <div
        id="sunset_glow__wave3"
        className="sunset_glow__wave absolute left-1/2 top-[100%] border border-indigo-400/30 bg-indigo-950/10"
        style={{
          ...initialTransform,
          height: "975px",
          // width: "130%",
          // minWidth: "130vw",
        }}
      />
    </div>
  );
}
