import EmployeeAccountPage from "@/components/EmployeeAccountPage";

export const instant = false;

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const id = typeof params?.id === "string" ? params.id : "";
  const view = params?.view === "upad" ? "upad" : "work";
  // The key gives every employee and tab its own open forms.
  return <EmployeeAccountPage key={`${id}-${view}`} employeeId={id} view={view} />;
}
