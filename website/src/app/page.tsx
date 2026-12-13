
"use client";

import { motion } from "framer-motion";
import Image from "next/image";

const features = [
  {
    number: "01",
    eyebrow: "ADMINISTRATOR EXPERIENCE",
    title: "Manage every event. Effortlessly.",
    description:
      "Take complete control of your events from one powerful dashboard. Create, update, organize, and manage events with ease.",
    points: [
      "Create and publish events",
      "Update event details and availability",
      "Manage and organize all events",
      "Monitor bookings and event activity",
    ],
    image: "/organize-1.png",
    imageAlt: "Planzo admin event management dashboard",
    reverse: false,
  },
  {
    number: "02",
    eyebrow: "INTELLIGENT AUTOMATION",
    title: "Your events. Your AI assistant.",
    description:
      "Meet your intelligent event management assistant. Simply describe what you need, and let AI handle event operations through natural conversations.",
    points: [
      "Create events using natural language",
      "Update and manage existing events",
      "AI-powered event operations",
      "Conversational and context-aware assistance",
    ],
    image: "/ai agent chat.png",
    imageAlt: "Planzo AI event management assistant",
    reverse: true,
  },
  {
    number: "03",
    eyebrow: "SEAMLESS USER EXPERIENCE",
    title: "Discover. Book. Experience.",
    description:
      "Find exciting events, reserve your spot, and receive your tickets instantly. Your next experience is just a few clicks away.",
    points: [
      "Explore and discover upcoming events",
      "Seamless and secure event booking",
      "Instant digital ticket generation",
      "Access your tickets whenever you need",
    ],
    image: "/booking-1.png",
    imageAlt: "Planzo event discovery and digital tickets",
    reverse: false,
  },
];

function FeatureSection({
  feature,
}: {
  feature: (typeof features)[number];
}) {
  return (
    <section
      className="relative flex min-h-[100dvh] w-full items-center overflow-hidden px-6 py-20 sm:px-10 lg:px-20"
    >
      <div
        className={`mx-auto grid w-full max-w-7xl items-center gap-14 lg:grid-cols-2 lg:gap-20 ${
          feature.reverse ? "lg:[&>*:first-child]:order-2" : ""
        }`}
      >
        {/* Image */}
        <motion.div
          initial={{
            opacity: 0,
            x: feature.reverse ? 60 : -60,
          }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="relative"
        >
          <div className="relative aspect-[5/4] overflow-hidden rounded-3xl border border-black/5 bg-[#f4eee8] shadow-[0_25px_80px_rgba(41,37,36,0.09)]">
            <Image
              src={feature.image}
              alt={feature.imageAlt}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-contain p-5 sm:p-8"
            />
          </div>

          <div className="pointer-events-none absolute -inset-5 -z-10 rounded-full bg-[#c45a43]/10 blur-3xl" />
        </motion.div>

        {/* Content */}
        <motion.div
          initial={{
            opacity: 0,
            x: feature.reverse ? -60 : 60,
          }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{
            duration: 0.9,
            delay: 0.15,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="flex flex-col"
        >
          <span className="mb-5 text-xs font-semibold tracking-[0.28em] text-[#c45a43]">
            {feature.eyebrow}
          </span>

          <span className="mb-5 font-mono text-sm text-[#c45a43]/70">
            / {feature.number}
          </span>

          <h2 className="max-w-xl font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-[#292524] sm:text-5xl lg:text-6xl">
            {feature.title}
          </h2>

          <p className="mt-7 max-w-lg text-base leading-8 text-[#78716c] sm:text-lg">
            {feature.description}
          </p>

          <div className="mt-9 flex flex-col gap-4">
            {feature.points.map((point, index) => (
              <motion.div
                key={point}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.3 + index * 0.1 }}
                className="flex items-center gap-3 text-sm text-[#57534e] sm:text-base"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#c45a43]/10 text-xs text-[#c45a43]">
                  ✓
                </span>
                {point}
              </motion.div>
            ))}
          </div>

          <div className="mt-10 h-px w-20 bg-[#c45a43]/50" />
          <span className="mt-5 text-xs tracking-[0.2em] text-[#a8a29e]">
            PLANZO — EVENT MANAGEMENT REIMAGINED
          </span>
        </motion.div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <main>
      {/* Hero */}
      <section
        aria-label="Planzo"
        className="relative flex min-h-[calc(100dvh-4.5rem)] w-full flex-col items-center justify-center overflow-hidden px-6 py-16 text-foreground"
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
          className="absolute inset-0 flex h-full w-full flex-col items-center justify-end pb-8 sm:pb-12"
        >
          {/* Architecture Flow */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              duration: 1.8,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="pointer-events-none absolute inset-x-0 top-0 bottom-24 flex items-center justify-center overflow-hidden sm:bottom-32"
          >
            <iframe
              src="/architecture-flow.html"
              title="Planzo Architecture Flow"
              tabIndex={-1}
              loading="eager"
              className="h-full w-full border-0 bg-transparent"
            />

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/20 via-transparent to-background/85" />
          </motion.div>

          {/* Ambient Glow */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{
              opacity: [0.65, 1, 0.65],
              scale: [0.9, 1.08, 0.9],
            }}
            transition={{
              opacity: {
                duration: 6,
                repeat: Infinity,
                ease: "easeInOut",
              },
              scale: {
                duration: 8,
                repeat: Infinity,
                ease: "easeInOut",
              },
            }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div
              className="h-72 w-72 rounded-full sm:h-96 sm:w-96"
              style={{
                background:
                  "radial-gradient(circle, rgba(196,90,67,0.14) 0%, rgba(201,169,110,0.1) 42%, transparent 72%)",
                filter: "blur(36px)",
              }}
            />
          </motion.div>

          {/* Logo */}
          <motion.h1
            initial={{
              opacity: 0,
              y: 45,
              scale: 0.94,
              letterSpacing: "0.5em",
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              letterSpacing: "0.26em",
            }}
            transition={{
              duration: 1.4,
              delay: 0.3,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative top-10 left-1/30 z-10 w-fit max-w-full whitespace-nowrap select-none text-center font-serif text-5xl font-bold text-[#292524] sm:text-7xl md:text-9xl lg:text-[10rem] xl:text-[12rem]"
          >
            PLANZO
          </motion.h1>
        </motion.div>
      </section>

      {/* Feature Sections */}
      {features.map((feature) => (
        <FeatureSection key={feature.number} feature={feature} />
      ))}
    </main>
  );
}
