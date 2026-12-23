import { Link, useParams } from "react-router-dom";
import { PlaceholderPage } from "./PlaceholderPage";

/**
 * One student.
 *
 * The id is read and not shown. It is in the address, so the page is
 * bookmarkable and reloadable today, but printing a database id at someone
 * who came here to read a name would be showing the plumbing.
 */
export function StudentPage() {
  const { studentId } = useParams();

  return (
    <PlaceholderPage title="Student">
      <p className="m-0">
        One student: what they have bought, where they are in the course, and
        the devices they watch on.
      </p>

      <p className="m-0 mt-3">
        <Link
          to="/admin/students"
          className="rounded-[4px] font-medium text-ink underline underline-offset-[3px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          data-student-id={studentId}
        >
          Back to students
        </Link>
      </p>
    </PlaceholderPage>
  );
}
