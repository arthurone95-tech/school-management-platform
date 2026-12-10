"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function PrivacyPolicyPage() {
  useEffect(() => {
    // Track page view (optional)
    if (typeof window !== "undefined") {
      window.gtag ? window.gtag("event", "view_page") : null;
    }
  }, []);

  return (
    <main className="min-h-screen bg-background py-12 px-4 md:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">Privacy &amp; Terms Policy</h1>

        <section className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">What data we collect</h2>
          <ul className="list-disc list-inside space-y-2">
            <li>
              <strong>Student records:</strong> Names, registration numbers, dates of birth,
              gender, guardian contact information, attendance records, academic progress,
              and disciplinary records.
            </li>
            <li>
              <strong>Staff records:</strong> Names, roles, contact information, employment
              dates, and assignment details.
            </li>
            <li>
              <strong>Financial records:</strong> Fee payment status, transaction references
              (partial), and billing information where applicable.
            </li>
            <li>
              <strong>Communications:</strong> Messages sent through the platform,
              newsletter subscriptions, and system notifications.
            </li>
          </ul>
        </section>

        <section className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">How we use your data</h2>
          <ul className="list-disc list-inside space-y-2">
            <li>
              <strong>Educational purposes:</strong> Tracking student progress, generating
              report cards, and supporting learning outcomes.
            </li>
            <li>
              <strong>Administration:</strong> Managing enrollments, class assignments, and
              scheduling examinations and events.
            </li>
            <li>
              <strong>Communications:</strong> Sending important alerts, parent notifications,
              and system updates.
            </li>
          </ul>
        </section>

        <section className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">Legal basis</h2>
          <p className="text-base mb-4">
            The processing of personal data is necessary for the performance of our contract
            with the school and its families, and for compliance with educational regulations
            in Ghana. For specific legal advice regarding Ghanaian data protection requirements,
            we recommend consulting qualified legal counsel.
          </p>
          <p className="text-base">
            The data controller is the school administration. Data processed through the
            platform's backend (Supabase) is handled according to the project's security
            settings and retention policies.
          </p>
        </section>

        <section className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">Your rights</h2>
          <ul className="list-disc list-inside space-y-2">
            <li>
              <strong>Access:</strong> You may request a copy of the personal data we hold
              about you or your child. Contact the school administration.
            </li>
            <li>
              <strong>Correction:</strong> You may request rectification of inaccurate or
              incomplete personal data.
            </li>
            <li>
              <strong>Erasure:</strong> You may request deletion of personal data, subject
              to legal retention obligations (e.g., examination records, financial records).
            </li>
            <li>
              <strong>Objection:</strong> You may object to certain processing activities.
              Contact the school administration for details.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-2xl font-semibold mb-4">Data security</h2>
          <p className="text-base mb-4">
            We implement reasonable technical and organizational measures to protect personal
            data against accidental or unlawful destruction, loss, alteration, unauthorized
            disclosure, or access. However, no method of transmission over the internet or
            electronic storage is 100% secure, and we cannot guarantee absolute security.
          </p>
          <p className="text-base">
            The platform runs on Supabase Free plan infrastructure with appropriate RLS
            policies. For production deployments, additional security measures would be
            implemented based on the project's infrastructure requirements.
          </p>
        </section>

        <section>
          <h2 className="text-2xl font-semibold mb-4">Contact</h2>
          <p className="text-base">
            For questions or requests regarding this privacy policy or your personal data,
            please contact the school administration or use the platform's support channels.
          </p>
        </section>
      </div>
    </main>
  );
}