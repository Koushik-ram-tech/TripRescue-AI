import { TravelImage } from '../ui/TravelImage';
export function TravelStories() {
  return (
    <section className="travel-stories" aria-label="Travel inspiration">
      <div className="travel-story-heading">
        <p className="travel-eyebrow">From the first idea to the next step</p>
        <h2>Make room for the journey.</h2>
        <p>Thoughtful planning. Clear information. Support when you need it.</p>
      </div>
      <div className="travel-story-grid">
        <article>
          <div className="travel-story-photo">
            <TravelImage scene="terminal" />
          </div>
          <div className="travel-story-copy">
            <span className="travel-eyebrow">Before departure</span>
            <h3>Know your options.</h3>
            <p>
              Review provider-reported schedules and prices. Choose what matters to you, without
              pressure to book.
            </p>
          </div>
        </article>
        <article>
          <div className="travel-story-photo">
            <TravelImage scene="coast" />
          </div>
          <div className="travel-story-copy">
            <span className="travel-eyebrow">A moment of perspective</span>
            <h3>Keep the bigger picture.</h3>
            <p>
              Explore how a simulated disruption becomes an understandable recovery plan. Policy
              evidence and uncertainty stay visible.
            </p>
          </div>
        </article>
      </div>
      <p className="travel-disclosure">
        Illustrative travel photography, not destination availability or customer experiences.
      </p>
    </section>
  );
}
