import { COLLECTOR } from "@/lib/collector";
export const cardColorById = (id: string) => COLLECTOR.find((c) => c.id === id)!;
