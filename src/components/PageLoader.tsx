const PageLoader = () => (
  <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
    <div
      className="w-14 h-14 rounded-full flex items-center justify-center"
      style={{
        background: 'linear-gradient(135deg, hsl(142 70% 35%), hsl(210 80% 45%))',
        animation: 'loader-breathe 1s ease-in-out infinite',
        boxShadow: '0 0 20px hsl(142 70% 35% / 0.3)',
      }}
    >
      <span className="text-white font-bold text-base tracking-tight select-none">SGV</span>
    </div>
    <div className="w-32 h-0.5 bg-border/50 rounded-full overflow-hidden">
      <div
        className="h-full rounded-full"
        style={{
          background: 'linear-gradient(90deg, hsl(142 70% 45%), hsl(210 80% 45%))',
          animation: 'loader-slide 0.8s ease-in-out infinite',
        }}
      />
    </div>
  </div>
);

export default PageLoader;
