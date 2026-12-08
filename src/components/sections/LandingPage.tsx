'use client';

import { Navbar } from '../layout/Navbar';
import { TravelStories } from './TravelStories';
import { Hero } from './Hero';
import { Features } from './Features';
import { HowItWorks } from './HowItWorks';
import { Stats } from './Stats';
import { Testimonials } from './Testimonials';
import { FAQ } from './FAQ';
import { CTA } from './CTA';
import { Footer } from '../layout/Footer';
import { ScrollProgressBar } from '../ui/ScrollProgressBar';

export function LandingPage() {
  return (
    <>
      <ScrollProgressBar />
      <Navbar />
      <main>
        <Hero />
        <Features />
        <TravelStories />
        <HowItWorks />
        <Stats />
        <Testimonials />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </>
  );
}
