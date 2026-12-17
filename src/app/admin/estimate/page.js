import EstimateRoute from "@/components/EstimateRoute";

export const instant = false;

export default async function EstimatePage({ searchParams }) {
  const params = await searchParams;
  return (
    <EstimateRoute
      key={params?.id || "new"}
      estimateId={params?.id || ""}
      view={params?.view === "1"}
      finalBill={params?.final === "1"}
    />
  );
}
