import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { AdProps, BRAND, FONT_STACK, layoutFor } from "../theme";
import { Caption } from "../components/Caption";
import { PlayerChip } from "../components/PlayerChip";
import { AdAudio, Sfx } from "../components/AdAudio";

/**
 * Partnership announcement — Paddle Ground San Fabian × DinkMatch.
 * "Book your courts now" + 3 easy steps + open play + partner outro. ~24s.
 * Scenes at 0 / 110 / 210 / 300 / 390 / 480 / 590.
 */
/**
 * VO timed per scene — measured durations at +8% rate:
 * hook 88f / now 95f / pick 67f / pay 67f / play 64f / openplay 116f / cta 105f.
 * Each starts just after its scene cut and ends inside (or at) the scene end.
 */
const VO_LINES = [
  { at: 10, file: "pg_hook" },
  { at: 112, file: "pg_now" },
  { at: 215, file: "pg_pick" },
  { at: 305, file: "pg_pay" },
  { at: 395, file: "pg_play" },
  { at: 480, file: "pg_openplay" },
  { at: 602, file: "pg_cta" },
];

/** Paddle Ground brand — black court, lime line, blue wave. */
const PG = {
  lime: "#a8d13a",
  blue: "#2f7fd6",
  night: "#0c0e09",
};

/** Dark paddle-court backdrop — lime/blue glows drifting over faint lines. */
const PaddleBackground: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = interpolate(frame, [0, 450], [0, 60]);
  return (
    <AbsoluteFill style={{ background: PG.night }}>
      <div
        style={{
          position: "absolute",
          width: "140%",
          height: "140%",
          left: "-20%",
          top: "-20%",
          background: `radial-gradient(ellipse at 30% 20%, ${PG.lime}30, transparent 55%), radial-gradient(ellipse at 75% 85%, ${PG.blue}2e, transparent 50%)`,
          transform: `translateY(${-drift}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: "18% 12%",
          border: `3px solid ${PG.lime}1f`,
          borderRadius: 12,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "12%",
          right: "12%",
          top: "50%",
          height: 3,
          background: `${PG.lime}1f`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Circular logo badge — spring pop + soft glow ring. */
const LogoBadge: React.FC<{
  src: string;
  size: number;
  delay?: number;
  glow?: string;
}> = ({ src, size, delay = 0, glow = PG.lime }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({
    frame: frame - delay,
    fps,
    config: { damping: 11, stiffness: 170 },
  });
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        boxShadow: `0 0 0 4px ${glow}55, 0 18px 50px rgba(0,0,0,0.55)`,
        transform: `scale(${pop})`,
        opacity: pop,
        flexShrink: 0,
      }}
    >
      <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </div>
  );
};

/** Beat 1 — partnership lockup: both logos + reveal. */
const PartnerScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const xPop = spring({ frame: frame - 22, fps, config: { damping: 12, stiffness: 200 } });
  const size = 200 * lay.fontScale;
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 36 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 30 * lay.fontScale }}>
        <LogoBadge src={staticFile("paddle-ground-logo.png")} size={size} />
        <div
          style={{
            fontFamily: FONT_STACK,
            fontWeight: 900,
            fontSize: 90 * lay.fontScale,
            color: "#fff",
            transform: `scale(${xPop}) rotate(${interpolate(xPop, [0, 1], [-25, 0])}deg)`,
            opacity: xPop,
            textShadow: `0 0 30px ${PG.lime}88`,
          }}
        >
          ×
        </div>
        <LogoBadge src={staticFile("logo.png")} size={size} delay={12} glow={BRAND.purpleFrom} />
      </div>
      <div
        style={{
          fontFamily: FONT_STACK,
          fontWeight: 900,
          fontSize: 54 * lay.fontScale,
          color: "#fff",
          textAlign: "center",
          lineHeight: 1.2,
          textShadow: "0 4px 30px rgba(0,0,0,0.5)",
        }}
      >
        Paddle Ground
        <br />
        <span style={{ color: PG.lime }}>San Fabian</span>
      </div>
      <Caption text="Official booking partner" size={30 * lay.fontScale} tone="gold" from={30} />
    </AbsoluteFill>
  );
};

/** Beat 2 — the hook: BOOK YOUR COURTS NOW. */
const HookScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 150 } });
  const pop2 = spring({ frame: frame - 10, fps, config: { damping: 12, stiffness: 150 } });
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 30 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <div
        style={{
          fontFamily: FONT_STACK,
          fontWeight: 900,
          fontSize: 88 * lay.fontScale,
          color: "#fff",
          textAlign: "center",
          lineHeight: 1.08,
          textShadow: "0 4px 30px rgba(0,0,0,0.5)",
        }}
      >
        <div style={{ transform: `scale(${0.8 + pop * 0.2})`, opacity: pop }}>
          BOOK YOUR
        </div>
        <div style={{ transform: `scale(${0.8 + pop * 0.2})`, opacity: pop }}>
          COURTS
        </div>
        <div
          style={{
            color: PG.lime,
            transform: `scale(${0.8 + pop2 * 0.2}) rotate(${interpolate(pop2, [0, 1], [4, 0])}deg)`,
            opacity: pop2,
            textShadow: `0 0 44px ${PG.lime}66`,
          }}
        >
          NOW.
        </div>
      </div>
      <Caption
        text="Paddle Ground San Fabian — officially online"
        size={30 * lay.fontScale}
        tone="gold"
        from={24}
      />
    </AbsoluteFill>
  );
};

/** Numbered step badge. */
const StepBadge: React.FC<{ n: number; title: string; size: number }> = ({ n, title, size }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 16 * size }}>
    <div
      style={{
        width: 62 * size,
        height: 62 * size,
        borderRadius: "50%",
        background: PG.lime,
        color: PG.night,
        fontFamily: FONT_STACK,
        fontWeight: 900,
        fontSize: 32 * size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 0 26px ${PG.lime}66`,
      }}
    >
      {n}
    </div>
    <div
      style={{
        fontFamily: FONT_STACK,
        fontWeight: 900,
        fontSize: 44 * size,
        color: "#fff",
        letterSpacing: 0.5,
      }}
    >
      {title}
    </div>
  </div>
);

/** Step 1 — pick a slot: mini grid fills in, two cells get selected. */
const StepPickScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const times = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"];
  const picked = [5, 6];
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 34 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <StepBadge n={1} title="PICK" size={lay.fontScale} />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 12 * lay.fontScale,
          background: "#fff",
          borderRadius: 22,
          padding: 20 * lay.fontScale,
          boxShadow: "0 18px 48px rgba(0,0,0,0.45)",
        }}
      >
        {times.map((t, i) => {
          const enter = spring({ frame: frame - 8 - i * 4, fps, config: { damping: 13, stiffness: 200 } });
          const isPicked = picked.includes(i);
          const pickedPop = spring({ frame: frame - 44 - picked.indexOf(i) * 10, fps, config: { damping: 10, stiffness: 220 } });
          const active = isPicked && pickedPop > 0.5;
          return (
            <div
              key={t}
              style={{
                fontFamily: FONT_STACK,
                fontWeight: 800,
                fontSize: 20 * lay.fontScale,
                textAlign: "center",
                borderRadius: 12,
                padding: `${12 * lay.fontScale}px ${8 * lay.fontScale}px`,
                background: active ? PG.lime : "#eef1e4",
                color: active ? PG.night : "#5b6152",
                transform: `scale(${enter * (isPicked ? 0.9 + pickedPop * 0.1 : 1)})`,
                opacity: enter,
                boxShadow: active ? `0 0 18px ${PG.lime}88` : "none",
              }}
            >
              {t}
            </div>
          );
        })}
      </div>
      <Caption text="Choose your court & time" size={30 * lay.fontScale} from={50} />
    </AbsoluteFill>
  );
};

/** Step 2 — pay: GCash card + proof upload + confirming chip. */
const StepPayScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 160 } });
  const chip = spring({ frame: frame - 40, fps, config: { damping: 11, stiffness: 200 } });
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 34 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <StepBadge n={2} title="PAY" size={lay.fontScale} />
      <div
        style={{
          width: 460 * lay.fontScale,
          maxWidth: "90%",
          background: "#fff",
          borderRadius: 24,
          padding: `${22 * lay.fontScale}px`,
          boxShadow: "0 18px 48px rgba(0,0,0,0.45)",
          transform: `scale(${0.85 + pop * 0.15})`,
          opacity: pop,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: `${4 * lay.fontScale}px 0 ${10 * lay.fontScale}px` }}>
          <Img
            src={staticFile("gcash-logo.svg")}
            style={{ width: 260 * lay.fontScale, objectFit: "contain" }}
          />
        </div>
        <div
          style={{
            fontFamily: FONT_STACK,
            fontWeight: 700,
            fontSize: 17 * lay.fontScale,
            color: "#4b5563",
            textAlign: "center",
            marginBottom: 12 * lay.fontScale,
          }}
        >
          Straight to the venue
        </div>
        <div
          style={{
            fontFamily: FONT_STACK,
            fontWeight: 700,
            fontSize: 18 * lay.fontScale,
            color: "#0b4fa8",
            background: "#e8f2ff",
            borderRadius: 12,
            padding: `${10 * lay.fontScale}px ${14 * lay.fontScale}px`,
            textAlign: "center",
          }}
        >
          📸 Snap your receipt — upload, done
        </div>
      </div>
      <div
        style={{
          fontFamily: FONT_STACK,
          fontWeight: 800,
          fontSize: 22 * lay.fontScale,
          color: BRAND.gold,
          background: "rgba(255,216,107,0.12)",
          border: `2px solid ${BRAND.gold}66`,
          borderRadius: 999,
          padding: `${10 * lay.fontScale}px ${26 * lay.fontScale}px`,
          transform: `scale(${chip})`,
          opacity: chip,
        }}
      >
        ⏱ Venue confirms — usually within minutes
      </div>
      <Caption text="No accounts, no cards, no hassle" size={30 * lay.fontScale} from={52} />
    </AbsoluteFill>
  );
};

/** Step 3 — play: confirmed check + booking ref card. */
const StepPlayScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const pop = spring({ frame: frame - 6, fps, config: { damping: 10, stiffness: 170 } });
  const card = spring({ frame: frame - 26, fps, config: { damping: 12, stiffness: 160 } });
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 34 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <StepBadge n={3} title="PLAY" size={lay.fontScale} />
      <div
        style={{
          width: 150 * lay.fontScale,
          height: 150 * lay.fontScale,
          borderRadius: "50%",
          background: BRAND.good,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 84 * lay.fontScale,
          color: "#fff",
          transform: `scale(${pop}) rotate(${interpolate(pop, [0, 1], [-15, 0])}deg)`,
          opacity: pop,
          boxShadow: `0 0 50px ${BRAND.good}66`,
        }}
      >
        ✓
      </div>
      <div
        style={{
          background: "#fff",
          borderRadius: 20,
          padding: `${16 * lay.fontScale}px ${30 * lay.fontScale}px`,
          boxShadow: "0 18px 48px rgba(0,0,0,0.45)",
          textAlign: "center",
          transform: `scale(${card})`,
          opacity: card,
        }}
      >
        <div style={{ fontFamily: FONT_STACK, fontWeight: 900, fontSize: 26 * lay.fontScale, color: BRAND.ink }}>
          BK-2026-0001
        </div>
        <div style={{ fontFamily: FONT_STACK, fontWeight: 700, fontSize: 18 * lay.fontScale, color: BRAND.grey }}>
          Today 14:00–16:00 · Court 1
        </div>
      </div>
      <Caption text="You're booked — see you on court" size={30 * lay.fontScale} tone="gold" from={34} />
    </AbsoluteFill>
  );
};

/** Beat 4 — open play: queue chips file in one by one. */
const OpenPlayScene: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const players = [
    { name: "Juan", skill: "intermediate" as const },
    { name: "Maria", skill: "beginner" as const },
    { name: "Paolo", skill: "advanced" as const },
    { name: "Ana", skill: "intermediate" as const },
  ];
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 30 * lay.fontScale,
        padding: lay.pad,
      }}
    >
      <Caption text="Open play, leveled up" size={46 * lay.fontScale} tone="gold" />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 12 * lay.fontScale,
          alignItems: "center",
        }}
      >
        {players.map((p, i) => {
          const slide = interpolate(frame, [10 + i * 10, 30 + i * 10], [-80, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const enter = spring({ frame: frame - 10 - i * 10, fps, config: { damping: 14, stiffness: 170 } });
          return (
            <div key={p.name} style={{ transform: `translateX(${slide}px)`, opacity: enter }}>
              <PlayerChip name={p.name} skill={p.skill} size={46 * lay.fontScale} width={280 * lay.fontScale} />
            </div>
          );
        })}
      </div>
      <Caption text="Smart queue · fair rotations · zero politics" size={28 * lay.fontScale} from={52} />
    </AbsoluteFill>
  );
};

/** Outro — partnership end card with booking CTA. */
const PartnerOutro: React.FC<{ aspect: AdProps["aspect"] }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lay = layoutFor(aspect);
  const pop = spring({ frame, fps, config: { damping: 13, stiffness: 140 } });
  const pill = spring({ frame: frame - 12, fps, config: { damping: 14, stiffness: 160 } });
  const breathe = 1 + Math.sin(frame / 1.15) * 0.025;
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 26 * lay.fontScale,
        padding: lay.pad,
        transform: `scale(${0.85 + pop * 0.15})`,
        opacity: pop,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 24 * lay.fontScale }}>
        <LogoBadge src={staticFile("paddle-ground-logo.png")} size={130 * lay.fontScale} />
        <LogoBadge src={staticFile("logo.png")} size={130 * lay.fontScale} delay={8} glow={BRAND.purpleFrom} />
      </div>
      <div
        style={{
          fontFamily: FONT_STACK,
          fontWeight: 900,
          fontSize: 52 * lay.fontScale,
          color: "#fff",
          textAlign: "center",
          lineHeight: 1.2,
          textShadow: "0 3px 26px rgba(0,0,0,0.5)",
        }}
      >
        Book your courts now
      </div>
      <div
        style={{
          background: PG.lime,
          color: PG.night,
          fontFamily: FONT_STACK,
          fontWeight: 900,
          fontSize: 34 * lay.fontScale,
          borderRadius: 999,
          padding: `${16 * lay.fontScale}px ${46 * lay.fontScale}px`,
          transform: `scale(${(0.8 + pill * 0.2) * breathe})`,
          opacity: pill,
          boxShadow: `0 10px 34px ${PG.lime}55`,
        }}
      >
        dinkmatch.club →
      </div>
      <div
        style={{
          fontFamily: FONT_STACK,
          fontWeight: 600,
          fontSize: 21 * lay.fontScale,
          color: "rgba(255,255,255,0.85)",
          textAlign: "center",
          lineHeight: 1.5,
        }}
      >
        Paddle Ground San Fabian
        <br />
        Espejo St., Poblacion, San Fabian, Pangasinan
      </div>
    </AbsoluteFill>
  );
};

export const PaddleGroundAd: React.FC<AdProps> = ({ aspect, voiceoverFile }) => (
  <AbsoluteFill>
    <PaddleBackground />
    <Sequence durationInFrames={110}>
      <PartnerScene aspect={aspect} />
    </Sequence>
    <Sequence from={110} durationInFrames={100}>
      <HookScene aspect={aspect} />
    </Sequence>
    <Sequence from={210} durationInFrames={90}>
      <StepPickScene aspect={aspect} />
    </Sequence>
    <Sequence from={300} durationInFrames={90}>
      <StepPayScene aspect={aspect} />
    </Sequence>
    <Sequence from={390} durationInFrames={90}>
      <StepPlayScene aspect={aspect} />
    </Sequence>
    <Sequence from={480} durationInFrames={110}>
      <OpenPlayScene aspect={aspect} />
    </Sequence>
    <Sequence from={590} durationInFrames={130}>
      <PartnerOutro aspect={aspect} />
    </Sequence>
    <Sfx at={110} file="whoosh" volume={0.5} />
    <Sfx at={210} file="whoosh" volume={0.5} />
    <Sfx at={254} file="dink" volume={0.6} />
    <Sfx at={264} file="dink" volume={0.6} />
    <Sfx at={390} file="whoosh" volume={0.5} />
    <Sfx at={398} file="win" volume={0.7} />
    <Sfx at={480} file="whoosh" volume={0.5} />
    <Sfx at={600} file="chime" volume={0.6} />
    <AdAudio lines={VO_LINES} voiceoverFile={voiceoverFile} />
  </AbsoluteFill>
);
