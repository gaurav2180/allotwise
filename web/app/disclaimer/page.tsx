import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell, LegalSection } from "@/components/legal-shell";

export const metadata: Metadata = {
  title: "Disclaimer — Allotwise",
  description: "What the numbers on Allotwise are, and are not — Buzz, estimates, and allotment results.",
};

export default function DisclaimerPage() {
  return (
    <LegalShell title="Disclaimer" updated="21 October 2026">
      <LegalSection title="1. Independent, unofficial tool">
        <p>
          Allotwise is an independent tool built to read data that registrars, exchanges, and public trackers
          already publish. It is not affiliated with, endorsed by, or connected to KFintech, Link Intime
          (MUFG Intime), Bigshare, Maashitla, Skyline, Purva, NSE, BSE, SEBI, InvestorGain, or any issuer company named on
          this site.
        </p>
      </LegalSection>

      <LegalSection title="2. Not investment advice">
        <p>
          Nothing on this site is investment, trading, or legal advice, and nothing here is a recommendation
          to buy, sell, hold, or apply for any security. Allotwise is not a SEBI-registered investment
          adviser. Speak to a licensed adviser before making a financial decision.
        </p>
      </LegalSection>

      <LegalSection title="3. Buzz is unofficial">
        <p>
          Buzz is Allotwise&rsquo;s name for the grey market premium: the unofficial premium at which IPO
          shares change hands informally before listing. It is read from a public tracker and reflects that
          sentiment — it is
          not a regulated price, not a quoted price, and not traded on any exchange. It moves daily, can be
          wrong or stale, and is not a forecast of where an issue will list.
        </p>
      </LegalSection>

      <LegalSection title="4. Estimated figures are illustrative">
        <p>
          &ldquo;Est. profit / lot&rdquo; and &ldquo;Est. gain&rdquo; are computed directly from Buzz (Buzz ×
          lot size, and Buzz as a percentage of issue price). Because the input is unofficial, the output is an
          illustration, not a guarantee — actual listing performance can differ substantially, including a
          loss.
        </p>
      </LegalSection>

      <LegalSection title="5. Allotment results">
        <p>
          Allotment status is fetched directly from the registrar you&rsquo;re checking against — KFintech,
          Link Intime (MUFG Intime), Bigshare, Maashitla, Skyline, or Purva, whichever one the issue uses — at the moment you
          run the check. Allotwise passes that result through; it does not decide, delay, or influence an
          allotment outcome. Errors, delays, or downtime at the registrar&rsquo;s end are outside
          Allotwise&rsquo;s control.
        </p>
      </LegalSection>

      <LegalSection title="6. Other third-party data">
        <p>
          The IPO list, dates, subscription figures and Buzz come from a public IPO-tracking site,
          InvestorGain (investorgain.com). Full price bands come from IPO Watch (ipowatch.in), whose own Buzz
          figures are shown, and named as such, only while InvestorGain has none. Either can lag the registrar
          or exchanges, or be temporarily
          unreachable — see{" "}
          <Link href="/terms" className="underline underline-offset-2 hover:no-underline">
            Terms
          </Link>{" "}
          for how the site behaves when a source is down.
        </p>
      </LegalSection>

      <LegalSection title="7. No warranty">
        <p>
          The service is provided &ldquo;as is&rdquo; and &ldquo;as available,&rdquo; without warranties of
          any kind, express or implied, including accuracy, completeness, or fitness for a particular
          purpose.
        </p>
      </LegalSection>

      <LegalSection title="8. Limitation of liability">
        <p>
          To the fullest extent the law allows, Allotwise and its operator are not liable for any loss —
          financial or otherwise — arising from a decision made in reliance on information shown on this
          site.
        </p>
      </LegalSection>

      <LegalSection title="9. Changes">
        <p>
          This disclaimer may be updated as the product changes. The date at the top of this page reflects the
          current version.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
