import { Link, useParams } from "react-router-dom";
import { PlaceholderPage } from "./PlaceholderPage";

export function LessonPage() {
  const { lessonId } = useParams();

  return (
    <PlaceholderPage title="Edit lesson">
      <p className="m-0">Its title, its video, what comes with it, and whether students can see it.</p>

      <p className="m-0 mt-3">
        <Link
          to="/admin/course"
          className="rounded-[4px] font-medium text-ink underline underline-offset-[3px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          data-lesson-id={lessonId}
        >
          Back to the course
        </Link>
      </p>
    </PlaceholderPage>
  );
}
