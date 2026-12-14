/**
 * Prints a project's review page for the studio API to serve (studio_api/service.py review_page):
 *   node scripts/studio/review-page.mjs <slug>
 * One renderer for the page; the API adds its token and handles every save.
 */
import { renderReview } from "./review.mjs";

process.stdout.write(renderReview(process.argv[2], { api: true }));
