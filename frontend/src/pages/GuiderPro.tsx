import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpenCheck,
  BrainCircuit,
  Check,
  Code2,
  Crown,
  Lightbulb,
  MessagesSquare,
  Route,
  Sparkles,
  Target,
} from "lucide-react";
import "./GuiderPro.css";

const monthlyPrice = 1500;
const annualDiscount = 46;
const annualPrice = monthlyPrice * 12 * (100 - annualDiscount) / 100;
const formatRupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

const features = [
  {
    icon: Sparkles,
    title: "AI code autocomplete",
    description: "Get context-aware code suggestions as you work through a problem.",
  },
  {
    icon: Code2,
    title: "Instant code judging",
    description: "Run solutions against test cases and review correctness and runtime feedback.",
  },
  {
    icon: MessagesSquare,
    title: "Ask Guide AI",
    description: "Request a hint, an explanation, or help understanding a tricky edge case.",
  },
  {
    icon: BrainCircuit,
    title: "Step-by-step solutions",
    description: "Learn the reasoning behind an approach, from the first insight to its complexity.",
  },
  {
    icon: BookOpenCheck,
    title: "Expanded question bank",
    description: "Practice curated DSA questions with topic and company context.",
  },
  {
    icon: Route,
    title: "Personalized preparation plan",
    description: "Follow a role-focused roadmap that turns skill gaps into clear next steps.",
  },
  {
    icon: Target,
    title: "Interview practice modes",
    description: "Build confidence with timed sessions and realistic interview-style prompts.",
  },
  {
    icon: Lightbulb,
    title: "Progress insights",
    description: "See the topics you have covered and where to focus your preparation next.",
  },
];

export default function GuiderPro() {
  const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
  const yearly = billing === "yearly";

  return (
    <main className="guider-pro-page">
      <section className="pro-hero">
        <div className="pro-hero-copy">
          <span className="pro-eyebrow"><Sparkles size={15} /> CAREER GUIDE PREMIUM</span>
          <h1>Meet <span>Guide Pro</span></h1>
          <p className="pro-lede">A focused toolkit for better practice, clearer feedback, and more confident interviews.</p>
          <a className="pro-primary-link" href="#pro-pricing">Explore plans <span aria-hidden="true">↓</span></a>
        </div>
        <div className="pro-hero-art" aria-hidden="true">
          <div className="pro-orbit orbit-one" />
          <div className="pro-orbit orbit-two" />
          <div className="pro-code-card">
            <div className="pro-code-dots"><i /><i /><i /></div>
            <span>function <b>yourNextRole</b>() &#123;</span>
            <span className="pro-code-indent"><em>practice</em>(with, <strong>purpose</strong>);</span>
            <span className="pro-code-indent"><em>return</em> <strong>confidence</strong>;</span>
            <span>&#125;</span>
          </div>
        </div>
      </section>

      <section className="pro-features" aria-labelledby="pro-features-heading">
        <div className="pro-section-heading">
          <p className="pro-eyebrow">MORE THAN A QUESTION BANK</p>
          <h2 id="pro-features-heading">Everything you need to prepare with purpose</h2>
          <p>One workspace to practice, understand your mistakes, and keep moving forward.</p>
        </div>
        <div className="pro-feature-grid">
          {features.map(({ icon: Icon, title, description }) => (
            <article className="pro-feature-card" key={title}>
              <span className="pro-feature-icon"><Icon size={20} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="pro-pricing" className="pro-pricing-section" aria-labelledby="pro-pricing-heading">
        <div className="pro-section-heading">
          <p className="pro-eyebrow">SIMPLE, TRANSPARENT PRICING</p>
          <h2 id="pro-pricing-heading">Choose the plan that fits your journey</h2>
          <p>Start monthly or save with an annual plan.</p>
        </div>

        <div className="pro-plan-card">
          <div className="pro-plan-topline">
            <div>
              <span className="pro-plan-label"><Crown size={15} /> GUIDE PRO</span>
              <h3>One plan. Full focus.</h3>
              <p>All Pro preparation features in one membership.</p>
            </div>
            <div className="pro-billing-toggle" role="group" aria-label="Choose billing period">
              <button type="button" aria-pressed={!yearly} onClick={() => setBilling("monthly")}>Monthly</button>
              <button type="button" aria-pressed={yearly} onClick={() => setBilling("yearly")}>Yearly <span>Save 46%</span></button>
            </div>
          </div>

          <div className="pro-price" aria-live="polite">
            {yearly ? (
              <>
                <div className="pro-price-main"><strong>{formatRupees(annualPrice)}</strong><span>/ year</span></div>
                <p><s>{formatRupees(monthlyPrice * 12)}</s> <b>{formatRupees(annualPrice / 12)} per month</b> when billed annually</p>
                <span className="pro-savings">You save {formatRupees(monthlyPrice * 12 - annualPrice)} a year</span>
              </>
            ) : (
              <>
                <div className="pro-price-main"><strong>{formatRupees(monthlyPrice)}</strong><span>/ month</span></div>
                <p>Billed monthly. Change your plan any time.</p>
              </>
            )}
          </div>

          <ul className="pro-included-list">
            <li><Check size={17} /> AI assistance while you practice</li>
            <li><Check size={17} /> Code execution and test feedback</li>
            <li><Check size={17} /> Guided DSA and interview preparation</li>
          </ul>
          <button className="pro-checkout-button" type="button" disabled>Subscriptions coming soon</button>
          <p className="pro-checkout-note">This is a plan preview. Online payment and subscription activation are not connected yet.</p>
          <Link className="pro-account-link" to="/signup">Create a free account <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
