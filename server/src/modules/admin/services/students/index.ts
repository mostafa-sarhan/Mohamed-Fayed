/**
 * What the rest of the server may use from the students service.
 *
 * Exactly what the students controller imports, plus the export generator the
 * test drives directly. The files beside this one import each other; this list
 * is the way in from outside the folder.
 */
export type { StudentAccess, StudentActionContext } from "./rules.js";
export { listStudents } from "./list.js";
export type { StudentListResult, StudentRow } from "./list.js";
export { getStudent } from "./detail.js";
export type { StudentDetail } from "./detail.js";
export { grantAccess, revokeAccess } from "./access.js";
export { suspendStudent, unsuspendStudent } from "./suspension.js";
export { resetStudentDevices, signOutStudentDevice } from "./devices.js";
export { exportFilename, exportStudents, recordExport } from "./export.js";
