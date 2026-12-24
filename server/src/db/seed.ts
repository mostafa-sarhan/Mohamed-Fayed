/**
 * Seeds the rows the site cannot work without: the two singleton content rows,
 * the approved home page and FAQ content, the course, and the owner account.
 *
 * It is idempotent by construction. Nothing here updates a row that already
 * exists, so running it against a live database will not undo the owner's
 * edits, and a second run reports every item as "kept" and writes nothing —
 * not even an `updatedAt` bump. The one exception is the owner's role and
 * status, which are repaired if they have drifted (and left alone otherwise).
 *
 * Run it with `npm run db:seed`, or as part of `prisma migrate reset`.
 */
import { Role, SocialPlatform, UserStatus } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { BUILT_IN_HOME, BUILT_IN_QUESTIONS } from "../modules/site/services/built-in.js";

/** The brand, and the display name the owner account starts with. */
const BRAND_NAME = "Mohamed Fayed";

/** Every line the run prints, so the summary reads as one block at the end. */
const log: string[] = [];

function created(what: string): void {
  log.push(`  created  ${what}`);
}

function kept(what: string): void {
  log.push(`  kept     ${what}`);
}

/** The settings row. Fixed id, so there can only ever be one. */
async function seedSiteSettings(): Promise<void> {
  const existing = await prisma.siteSettings.findUnique({ where: { id: "site" } });
  if (existing) return kept(`SiteSettings "site"`);

  await prisma.siteSettings.create({
    data: { id: "site", brandName: BRAND_NAME },
  });
  created(`SiteSettings "site"`);
}

/** The home page copy. Fixed id, same reasoning as SiteSettings. */
async function seedHomeContent(): Promise<void> {
  const existing = await prisma.homeContent.findUnique({ where: { id: "home" } });
  if (existing) return kept(`HomeContent "home"`);

  // The same words the site shows when nothing has been saved at all.
  const home = BUILT_IN_HOME;
  await prisma.homeContent.create({
    data: {
      id: "home",
      heroKicker: home.heroKicker.en,
      heroKickerAr: home.heroKicker.ar,
      heroTitle: home.heroTitle.en,
      heroTitleAr: home.heroTitle.ar,
      heroSubtitle: home.heroSubtitle.en,
      heroSubtitleAr: home.heroSubtitle.ar,
      heroCtaLabel: home.heroCtaLabel.en,
      heroCtaLabelAr: home.heroCtaLabel.ar,
      mentorName: home.mentorName.en,
      mentorNameAr: home.mentorName.ar,
      mentorBio: home.mentorBio.en,
      mentorBioAr: home.mentorBio.ar,
      footerDescription: home.footerDescription.en,
      footerDescriptionAr: home.footerDescription.ar,
    },
  });
  created(`HomeContent "home"`);
}

/**
 * The approved questions, written only into an empty table. They are free text
 * the owner is expected to rewrite, so matching an existing row on its wording
 * would be fragile: once there is any FAQ at all, this step stands back.
 */
async function seedFaqItems(): Promise<void> {
  const count = await prisma.faqItem.count();
  if (count > 0) return kept(`FaqItem (${count} already present)`);

  await prisma.faqItem.createMany({
    data: BUILT_IN_QUESTIONS.map(({ question, answer }, index) => ({
      question: question.en,
      questionAr: question.ar,
      answer: answer.en,
      answerAr: answer.ar,
      position: index + 1,
    })),
  });
  created(`FaqItem x${String(BUILT_IN_QUESTIONS.length)}`);
}

/**
 * One link per platform. The platform is a stable key, so this fills in a
 * missing row without touching a url the owner has already set.
 */
async function seedSocialLinks(): Promise<void> {
  const wanted: { platform: SocialPlatform; position: number }[] = [
    { platform: SocialPlatform.INSTAGRAM, position: 1 },
    { platform: SocialPlatform.TIKTOK, position: 2 },
    { platform: SocialPlatform.YOUTUBE, position: 3 },
    { platform: SocialPlatform.WHATSAPP, position: 4 },
  ];

  for (const { platform, position } of wanted) {
    const existing = await prisma.socialLink.findFirst({ where: { platform } });
    if (existing) {
      kept(`SocialLink ${platform}`);
      continue;
    }
    /*
     * The row exists so the order is already decided; the address does not,
     * because there is no address yet.
     *
     * It used to be "#". That is a link, as far as anything reading this
     * table can tell, so the footer drew four circles that went nowhere and
     * the owner's first visit to Settings was four boxes to clear. An empty
     * string is not an address, and everything that draws these checks.
     */
    await prisma.socialLink.create({ data: { platform, url: "", position } });
    created(`SocialLink ${platform}`);
  }
}

/** The course itself, unpublished and unpriced until the owner says otherwise. */
async function seedCourse(): Promise<void> {
  const slug = "ai-commercials";
  const existing = await prisma.course.findUnique({ where: { slug } });
  if (existing) return kept(`Course "${slug}"`);

  await prisma.course.create({
    data: { slug, title: "AI Commercials", priceCents: 0, isPublished: false },
  });
  created(`Course "${slug}"`);
}

/**
 * The single owner account, taken from OWNER_EMAIL.
 *
 * No password is set: signing in as the owner needs the auth stage. If some
 * other account already holds the OWNER role this stops rather than creating a
 * second one, because two owners is a state the rest of the system does not
 * expect.
 */
async function seedOwner(): Promise<void> {
  const email = env.OWNER_EMAIL;

  const otherOwner = await prisma.user.findFirst({
    where: { role: Role.OWNER, email: { not: email } },
  });
  if (otherOwner) {
    throw new Error(
      `${otherOwner.email} is already the owner, but OWNER_EMAIL is ${email}. ` +
        `Refusing to create a second owner: point OWNER_EMAIL back at the existing ` +
        `account, or change that account's role by hand first.`,
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });

  if (!existing) {
    await prisma.user.create({
      data: { email, name: BRAND_NAME, role: Role.OWNER, status: UserStatus.ACTIVE },
    });
    created(`User ${email} (OWNER)`);
    return;
  }

  // Already there. Only write if the role or status has drifted, so a repeat
  // run is a true no-op.
  const needsRepair = existing.role !== Role.OWNER || existing.status !== UserStatus.ACTIVE;
  if (!needsRepair) {
    kept(`User ${email} (OWNER)`);
    return;
  }

  await prisma.user.update({
    where: { email },
    data: { role: Role.OWNER, status: UserStatus.ACTIVE, suspendedAt: null, suspendReason: null },
  });
  log.push(`  repaired User ${email} -> role OWNER, status ACTIVE`);
}

/** Row counts for every table, so a run says exactly what is in the database. */
async function reportCounts(): Promise<void> {
  const counts: [string, number][] = [
    ["User", await prisma.user.count()],
    ["AdminTwoFactor", await prisma.adminTwoFactor.count()],
    ["RecoveryCode", await prisma.recoveryCode.count()],
    ["Session", await prisma.session.count()],
    ["EmailToken", await prisma.emailToken.count()],
    ["Course", await prisma.course.count()],
    ["Module", await prisma.module.count()],
    ["Lesson", await prisma.lesson.count()],
    ["Asset", await prisma.asset.count()],
    ["LessonAttachment", await prisma.lessonAttachment.count()],
    ["LessonProgress", await prisma.lessonProgress.count()],
    ["Payment", await prisma.payment.count()],
    ["Enrollment", await prisma.enrollment.count()],
    ["SiteSettings", await prisma.siteSettings.count()],
    ["SocialLink", await prisma.socialLink.count()],
    ["HomeContent", await prisma.homeContent.count()],
    ["ShowcaseItem", await prisma.showcaseItem.count()],
    ["FaqItem", await prisma.faqItem.count()],
    ["AuditLog", await prisma.auditLog.count()],
  ];

  const width = Math.max(...counts.map(([name]) => name.length));
  console.log("\nRow counts");
  for (const [name, count] of counts) {
    console.log(`  ${name.padEnd(width)}  ${count}`);
  }
}

async function main(): Promise<void> {
  console.log("Seeding\n");
  await seedSiteSettings();
  await seedHomeContent();
  await seedFaqItems();
  await seedSocialLinks();
  await seedCourse();
  await seedOwner();

  console.log(log.join("\n"));
  await reportCounts();
}

try {
  await main();
} catch (error) {
  console.error("\nSeed failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
