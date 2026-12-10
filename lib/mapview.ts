// Where the teacher is on the course map: the lesson in the middle of the view (components/teacher/CourseMap.tsx), by
// course. Student View opens on that lesson's week (components/teacher/StudentViewButton.tsx).
const inView = new Map<string, string>();
export const setMapLesson = (courseId: string, lessonId: string | null) => { if (lessonId) inView.set(courseId, lessonId); };
export const mapLesson = (courseId: string) => inView.get(courseId);
