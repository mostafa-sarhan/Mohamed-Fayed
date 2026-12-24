-- The first seed wrote a placeholder headline and three questions answered
-- "Placeholder answer. Replace this from the dashboard." Now that the public
-- page reads these rows, they would be shown to visitors in place of the
-- approved page. This gives such a database the approved words.
--
-- It touches only rows nobody has edited: the headline has to be the seed's
-- own and have no Arabic, and the questions have to be exactly those three.
UPDATE "HomeContent" SET
  "heroTitle" = E'From zero to\ncreating professional\ncommercials with AI.',
  "heroTitleAr" = E'تعلم صناعة الإعلانات\nالاحترافية بالذكاء\nالاصطناعي من الصفر.',
  "heroSubtitle" = E'An all-in-one program that takes you from zero experience to creating professional images and videos with AI. Learn the tools, develop creative concepts, build your portfolio and online presence, create content, and learn how to find and work with clients — all with a private creative community.',
  "heroSubtitleAr" = E'مش مجرد كورس أدوات. هتتعلم إزاي تحول أفكارك لصور وفيديوهات إعلانية، وتبني بورتفوليو وموقع لشغلك، وتصنع محتوى وتوصل للعملاء. رحلة متكاملة من أول خطوة، مع مجتمع خاص تتعلم وتتطور معاه.',
  "heroCtaLabel" = E'Join the course',
  "heroCtaLabelAr" = E'انضم للكورس',
  "mentorName" = E'Mohamed\nFayed',
  "mentorNameAr" = E'محمد\nفايد',
  "mentorBio" = E'I’m a creative director and AI visual producer specializing in commercial images, product campaigns and video production. I created this program to share the practical workflows behind my client projects and help you develop both the creative skills and business knowledge needed to start working with brands. We’ll explore real commercial projects created for actual clients.',
  "mentorBioAr" = E'أنا محمد فايد، مخرج إبداعي متخصص في إنتاج الصور والفيديوهات الإعلانية بالذكاء الاصطناعي. عملت البرنامج ده عشان أشارك معاك طريقة شغلي في المشاريع الحقيقية، وأساعدك تبني مهاراتك وتتعلم إزاي تقدم خدمات احترافية للبراندات. هنشتغل على مشاريع مبنية على شغل حقيقي لعملاء حقيقيين.',
  "heroKicker" = E'Recorded course in AI visuals and AI video',
  "heroKickerAr" = E'كورس مسجل في الصور والفيديو بالذكاء الاصطناعي',
  "footerDescription" = E'Learn to make commercials with AI, from your first idea to your first paying client.',
  "footerDescriptionAr" = E'اتعلم صناعة الإعلانات بالذكاء الاصطناعي، من أول فكرة لحد أول عميل.'
WHERE "id" = 'home'
  AND "heroTitle" = 'Create product commercials with AI.'
  AND "heroTitleAr" IS NULL;

DO $$
DECLARE
  placeholder CONSTANT text := 'Placeholder answer. Replace this from the dashboard.';
BEGIN
  IF (SELECT count(*) FROM "FaqItem") = 3
     AND (SELECT count(*) FROM "FaqItem" WHERE "answer" = placeholder AND "answerAr" IS NULL) = 3
  THEN
    DELETE FROM "FaqItem";
    INSERT INTO "FaqItem" ("id", "question", "questionAr", "answer", "answerAr", "position", "updatedAt") VALUES
      (gen_random_uuid()::text, E'Do I need any previous experience?', E'هل محتاج خبرة سابقة؟', E'No. The program starts from zero, with no previous AI or production experience required.', E'لأ، هنبدأ معاك من الصفر ومش محتاج خبرة في الذكاء الاصطناعي أو الإنتاج.', 1, now()),
      (gen_random_uuid()::text, E'Are the sessions live?', E'هل المحاضرات لايف؟', E'No. All lessons are recorded, so you can learn at your own pace.', E'كل الدروس مسجلة وتقدر تتعلم في الوقت اللي يناسبك.', 2, now()),
      (gen_random_uuid()::text, E'Which tools does the program use?', E'هنستخدم أدوات إيه؟', E'You will learn how to choose between Claude and ChatGPT, and between Magnific and Higgsfield, depending on your needs. The tools and subscription options are introduced in the AI Tools chapter.', E'هتتعلم تختار بين Claude وChatGPT، وبين Magnific وHiggsfield حسب احتياجاتك. هنشرح الأدوات والاشتراكات في شابتر AI Tools.', 3, now()),
      (gen_random_uuid()::text, E'How long do I keep access?', E'هفضل محتفظ بالبرنامج لمدة قد إيه؟', E'You get lifetime access to the program.', E'هيكون عندك وصول للبرنامج مدى الحياة.', 4, now()),
      (gen_random_uuid()::text, E'Is there a community?', E'هل فيه مجتمع خاص؟', E'Yes. You get access to a private creative community and lifetime feedback on WhatsApp.', E'أيوه، هتنضم لمجتمع إبداعي خاص، ومعاك فيدباك مدى الحياة على واتساب.', 5, now()),
      (gen_random_uuid()::text, E'How do I pay?', E'إزاي أدفع؟', E'You can pay through the course platform or via InstaPay by contacting us on WhatsApp.', E'تقدر تدفع من خلال منصة البرنامج أو بإنستاباي عن طريق التواصل معانا على واتساب.', 6, now());
  END IF;
END $$;
