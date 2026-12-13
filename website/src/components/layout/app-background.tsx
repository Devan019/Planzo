
export function AppBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#FAF9F6]"
    >
      {/* Grid */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `
            linear-gradient(rgba(41, 37, 36, 0.07) 1px, transparent 1px),
            linear-gradient(90deg, rgba(41, 37, 36, 0.07) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }}
      />

      {/* Red ambient glow */}
      <div
        className="absolute -right-40 -top-40 h-150 w-150 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(196,90,67,0.16), transparent 70%)",
          filter: "blur(50px)",
        }}
      />

      <div
        className="absolute -bottom-40 -left-40 h-125 w-125 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(196,90,67,0.12), transparent 70%)",
          filter: "blur(50px)",
        }}
      />
    </div>
  );
}
