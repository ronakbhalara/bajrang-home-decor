import AccountPage from "@/components/AccountPage";

export const instant = false;

export default async function PurchaseAccountPage({ searchParams }) {
  const params = await searchParams;
  return <AccountPage side="supplier" accountKey={params?.party || ""} />;
}
