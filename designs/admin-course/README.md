# Course and Lesson: design reference

`png/` is how each screen looks. `html/` is the same markup with its exact sizes and spacing.
Colours come from `client/src/styles/tokens.css`. Where a file here disagrees with it, tokens.css wins.

| Files | Screen |
| --- | --- |
| `1-course-*` | `/admin/course`: modules, lessons, order, free preview, Published |
| `2-lesson-*` | `/admin/course/lessons/:lessonId`: title, description, video, files |
| `2-lesson-desktop-uploading`, `-ready` | Video states. For the video stage, not this one |

The course, lessons and files shown are sample content. Never seed them or hard-code them.

## Agreed changes that the pictures do not show

1. **Hidden lessons.** A new lesson starts hidden. A lesson row that is hidden shows a neutral `Hidden` tag before the video tag. The lesson page has a `Published` switch row above `Free preview`, in the same style, with "Students can see this lesson once its video is ready."
2. **Module menu.** `Rename` becomes a small menu with Rename and Delete module, on desktop and phone.
3. **Delete.** Deleting a lesson or a module asks first, in the existing Dialog. A module that still has lessons cannot be deleted; the dialog says to move or delete them first.
4. **Order without dragging.** Every module and lesson also has Move up and Move down. On phone these are the main way, inside a small menu; the drag handle is not shown there.
5. **Moving between modules.** A lesson can be dragged into another module. Its page also has a Module select.
6. **Empty states.** No modules yet: "Start with your first module" and Add module. An empty module: "No lessons yet" and Add lesson.
7. **Preview as student** is left out until the student's lesson page exists.
8. **Save changes** says "Saved" only after the server has answered. Leaving with unsaved changes asks first.
9. **Payments badge.** The `3` beside Payments in the sidebar is sample data. Do not add it.
