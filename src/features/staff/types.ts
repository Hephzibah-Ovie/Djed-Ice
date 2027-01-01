export type StaffDirectoryEntry = {
  id: string;
  name: string;
  recordedRole: string;
  accountLinked: boolean;
};

export type StaffDirectoryPage = {
  staff: StaffDirectoryEntry[];
  nextPage: number | null;
};
