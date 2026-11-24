import { courseEvent, type CourseEvent } from "./engine";

export function buildCourse(seed: bigint): CourseEvent[] {
  return Array.from({ length: 100 }, (_, index) => courseEvent(seed, index));
}
