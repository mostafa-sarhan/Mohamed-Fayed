-- Run once, on the first import. The owner, the course, its films, the home
-- page and the settings stay; everything the tests made goes.
DELETE FROM "AuditLog";
DELETE FROM "WebhookEvent";
DELETE FROM "Enrollment";
DELETE FROM "Payment";
DELETE FROM "Coupon";
DELETE FROM "LessonProgress";
DELETE FROM "DeviceAttempt";
DELETE FROM "EmailToken";
DELETE FROM "AdminSignInChallenge";
DELETE FROM "AdminKnownDevice";
DELETE FROM "Session";
DELETE FROM "User" WHERE "role" <> 'OWNER';

SELECT 'Moved: ' || (SELECT count(*) FROM "Lesson") || ' lessons, '
  || (SELECT count(*) FROM "Asset") || ' files. Owner: '
  || coalesce((SELECT string_agg("email", ', ') FROM "User"), 'none') AS " ";
