'use client';
import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { TravelImage } from '../ui/TravelImage';
export function Hero() {
  return (
    <section className="travel-hero">
      <div className="travel-hero-copy">
        <p className="travel-eyebrow">A clearer way to travel</p>
        <h1>
          Your next journey.
          <br />
          <span>A little more peace of mind.</span>
        </h1>
        <p className="travel-intro">
          Tell us where you want to go. Compare flight research, explore a simulated journey, and
          find clear next steps when plans change.
        </p>
        <div className="travel-actions">
          <Link className="travel-primary" href="/dashboard">
            Plan my journey <ArrowRight size={18} />
          </Link>
          <a className="travel-secondary" href="#how-it-works">
            See how it works
          </a>
        </div>
        <p className="travel-note">
          <ShieldCheck size={16} /> You stay in control. Research, not ticket sales.
        </p>
        <p className="travel-disclosure">
          Educational prototype · Fictional reservations · Simulated monitoring
        </p>
      </div>
      <figure className="travel-hero-photo">
        <TravelImage scene="clouds" hero />
        <figcaption>
          A new perspective, above the clouds.<span>Travel photography · not a flight offer</span>
        </figcaption>
      </figure>
    </section>
  );
}
