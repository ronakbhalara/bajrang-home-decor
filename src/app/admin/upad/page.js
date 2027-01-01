import EmployeePage from "@/components/EmployeePage";

export const instant = false;

export default async function Page({ searchParams }) {
  const params = await searchParams;
  return <EmployeePage view={params?.view === "upad" ? "upad" : "work"} />;
}
