import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  CirclePlay,
  Ellipsis,
  Facebook,
  Heart,
  Instagram,
  Layers,
  Linkedin,
  Menu,
  MessageCircle,
  Music2,
  PenLine,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useState } from "react";
import { Wordmark } from "../components/Wordmark";

const steps = [
  [
    "Start with a brief",
    "Describe the post, who it’s for and the tone you want. Pick a template or start from scratch.",
    "A weekend guide to Manarola for first-time visitors. Keep it relaxed, with one tip for catching the sunset.",
  ],
  [
    "Make it yours",
    "Edit the draft, check its length and save the version that sounds like you.",
    "A little secret from Manarola: take the path above the harbour before sunset. The whole village turns gold. Who would you bring?",
  ],
  [
    "Plan your week",
    "Choose a time in the calendar. Send the post to Buffer for automatic publishing or share it yourself.",
    "Friday · 5:30 PM · Instagram",
  ],
];
const questions = [
  [
    "Can I start for free?",
    "Yes. The free plan includes five generations per month, ten saved posts, one brand profile and basic templates. No payment details are required.",
  ],
  [
    "Do I need an AI key?",
    "No. Select Free device AI in the generator to write in your browser. The first download is about 160 MB. Optional cloud providers may charge for usage.",
  ],
  [
    "Does PostPilot publish for me?",
    "Yes. Choose Auto-publish on a calendar post, select a connected Buffer channel and confirm the time. You can also keep entries manual. Instagram and TikTok require media.",
  ],
];
function Preview() {
  return (
    <div className="sample" aria-label="Example Instagram post">
      <div className="halo" />
      <svg
        className="flight"
        viewBox="0 0 530 465"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4 297C-5 169 120 176 65 104S9 185 121 84Q175 34 231 56 M380 397C509 445 566 318 475 349S516 428 528 256"
          stroke="#818fed"
          strokeWidth="2"
          strokeDasharray="6 7"
        />
        <path
          d="M110 42l-9-24m28 19 2-27M94 57 72 43"
          stroke="#4d57de"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </svg>
      <div className="polaroid">
        <div>
          <img alt="" src="/manarola.webp" />
          Roam Studio
          <Check size={14} />
          <Ellipsis size={20} />
        </div>
        <img
          className="coast"
          src="/manarola.webp"
          alt="Colorful houses on the cliffs of Manarola, Italy"
        />
        <div>
          <Heart fill="#f46b65" color="#f46b65" />
          <MessageCircle />
          <Send />
          <Bookmark />
        </div>
      </div>
      <div className="slot">
        <CalendarDays />
        <div>
          <strong>Scheduled</strong>
          <span>Friday, 5:30 PM</span>
        </div>
        <Check size={18} />
      </div>
      <div className="caption">
        <strong>
          <Sparkles size={17} /> Post caption
        </strong>
        <p>Slow mornings, salty air and a little Italian sunshine. ☀️</p>
        <span>#CinqueTerre &nbsp; #Italy</span>
      </div>
    </div>
  );
}
export function LandingPage() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  return (
    <div
      className="marketing"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <header className="pp-wrap">
        <Link to="/" aria-label="PostPilot AI home">
          <Wordmark />
        </Link>
        <nav
          id="site-links"
          className={open ? "expanded" : ""}
          onClick={() => setOpen(false)}
        >
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div>
          <Link to="/login">Log in</Link>
          <Link className="pp-btn" to="/register">
            Get started <ArrowRight size={16} />
          </Link>
          <button
            aria-controls="site-links"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <div className="sky">
          <section className="pp-wrap pitch">
            <div>
              <div className="kicker">
                <Sparkles size={16} /> Social media content studio
              </div>
              <h1>
                One idea.
                <br />A week of <em>posts.</em>
              </h1>
              <p>
                Turn rough ideas into captions that sound like you. Write, edit
                and plan your social content in one place.
              </p>
              <div className="join">
                <Link to="/register" className="pp-btn">
                  Start for free <ArrowRight size={18} />
                </Link>
                <a href="#how-it-works">
                  <CirclePlay size={21} /> How it works
                </a>
              </div>
              <small>
                <Check size={15} /> No credit card required
              </small>
            </div>
            <Preview />
          </section>
        </div>
        <div className="networks">
          <div className="pp-wrap">
            <span>Write for</span>
            <b>
              <Instagram />
              Instagram
            </b>
            <b>
              <Linkedin />
              LinkedIn
            </b>
            <b>
              <Facebook />
              Facebook
            </b>
            <b>
              <Music2 />
              TikTok
            </b>
            <b>𝕏</b>
          </div>
        </div>
        <section className="pp-wrap block-pp" id="features">
          <h2>
            From first thought to <em>final draft.</em>
          </h2>
          <div className="tools-pp">
            {(
              [
                [
                  PenLine,
                  "Writing studio",
                  "Choose a platform, audience and tone. Try free on-device AI for your first draft.",
                ],
                [
                  Layers,
                  "Content library",
                  "Keep saved posts, favorite ideas and brand details together. Search by platform, date or format.",
                ],
                [
                  CalendarDays,
                  "Content calendar",
                  "See your month at a glance. Pick dates for upcoming posts and keep track of what you’ve shared.",
                ],
              ] as const
            ).map(([Icon, title, detail]) => (
              <article key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="walk" id="how-it-works">
          <div className="pp-wrap">
            <div>
              <h2>How it works</h2>
              {steps.map(([title, detail], i) => (
                <button
                  key={title}
                  aria-expanded={i === active}
                  onClick={() => setActive(i)}
                >
                  <strong>
                    0{i + 1} &nbsp; {title}
                    <ChevronDown size={18} />
                  </strong>
                  {active === i && <span>{detail}</span>}
                </button>
              ))}
            </div>
            <article aria-live="polite">
              <img src="/manarola.webp" alt="" />
              <strong>
                {["Post brief", "Edited caption", "On the calendar"][active]}
              </strong>
              <p>{steps[active][2]}</p>
            </article>
          </div>
        </section>
        <section className="pp-wrap answers" id="pricing">
          <div>
            <h2>
              Start <em>free.</em>
            </h2>
            <p>
              5 generations per month · 10 saved posts
              <br />1 brand profile · Basic templates
            </p>
            <p>
              <strong>Monthly plans in USD</strong>
              <br />Creator $20 · Business $49 · Agency $72
            </p>
            <Link className="pp-btn" to="/register">
              Create an account <ArrowRight size={17} />
            </Link>
          </div>
          <div id="faq">
            <h3>Frequently asked questions</h3>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <ChevronDown size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="pp-wrap">
        <Link to="/">
          <Wordmark />
        </Link>
        <small>© {new Date().getFullYear()} PostPilot AI</small>
        <Link to="/login">Log in</Link>
      </footer>
    </div>
  );
}
