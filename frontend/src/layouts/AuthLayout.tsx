import React from 'react';
import { BrandLockup, BrandMark } from '../components/brand/BrandMark';
import { CampusBackgroundSlideshow } from '../components/CampusBackgroundSlideshow';
import { CAMPUS_PHOTOS } from '../lib/campusPhotos';
import './AuthLayout.css';

/** What CCMS does, in its own three words. Every line describes a feature that exists. */
const STEPS = [
  { word: 'Report.', text: 'Send an issue to the right campus department, privately or on the campus feed.' },
  { word: 'Resolve.', text: 'Department staff and your hostel committee update it, and every step is recorded.' },
  { word: 'Improve.', text: 'Rate the fix, or reopen it within 7 days if the problem comes back.' },
];

/** Shared frame for sign-in and registration: campus photographs behind the CCMS panel. */
export function AuthLayout({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={`auth-layout ${centered ? 'auth-layout--centered' : ''}`}>
      <CampusBackgroundSlideshow photos={CAMPUS_PHOTOS} />
      <main className="auth-layout__main" id="main">
        <section className="auth-intro" aria-label="About CCMS">
          <BrandMark size={72} tone="dark" className="auth-intro__mark" />
          <p className="auth-intro__eyebrow">Dhirubhai Ambani University</p>
          <p className="auth-intro__title">Campus Complaint Management System</p>
          <ol className="auth-intro__steps">
            {STEPS.map((step) => (
              <li key={step.word}>
                <span className="auth-intro__word">{step.word}</span>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="auth-panel">
          <header className="auth-panel__brand">
            <BrandLockup size={48} className="auth-panel__lockup" />
            <img src="/dau-logo.png" alt="Dhirubhai Ambani University" className="auth-panel__logo" width={124} height={65} />
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
