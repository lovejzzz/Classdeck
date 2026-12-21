// What a card's Work tab view is given: the card, the course as the teacher has it, and a way to open one student's
// work (the merged WorkReview, under the class view).
import type { Course, CourseState, Module } from "@/lib/types";

export type WorkProps = {
  course: Course;
  m: Module;
  state: CourseState;
  readOnly?: boolean;
  onChanged: () => void;
  /** Open this student's work on the card (WorkReview, below). */
  onPick: (studentId: string) => void;
  /** Change the card's own settings (a poll's anonymity, when students see results), as the editor does. Unset: the view
   *  saves the card's lesson itself. */
  onCard?: (patch: Partial<Module>) => void;
  /** Go to the card's Answers tab (where a vote is made anonymous). Unset outside the card's window. */
  onAnswers?: () => void;
};
