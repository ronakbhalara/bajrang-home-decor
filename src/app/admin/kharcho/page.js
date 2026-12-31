import ExpensePage from "@/components/ExpensePage";

export const instant = false;

export default async function Page({ searchParams }) {
  const params = await searchParams;
  return <ExpensePage view={params?.view === "history" ? "history" : "active"} />;
}
