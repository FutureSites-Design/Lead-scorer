import { LeadScorer } from "./LeadScorer";

export const dynamic = "force-dynamic";

export default function LeadScorerPage() {
  return <LeadScorer hasGoogleKey={!!process.env.GOOGLE_PLACES_API_KEY} />;
}
