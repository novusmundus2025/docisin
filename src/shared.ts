export const roles = [
  "Admin",
  "Doctor",
  "Nurse",
  "Secretary",
  "Cashier",
] as const;
export type User = {
  id: number;
  name: string;
  username: string;
  roles: string[];
};
export type Visit = {
  id: number;
  patient: string;
  doctor: string;
  doctorId: number;
  day: string;
  time: string;
  status: string;
};
export type State = {
  clinic: string;
  user?: User;
  change?: boolean;
  staff?: User[];
  visits?: Visit[];
  doctors?: User[];
};
export type Command = { action: string; [key: string]: unknown };
export type Result = { state: State; error?: string };
declare global {
  interface Window {
    clinic: (request: Command) => Promise<Result>;
  }
}
