import AccountPage from "@/components/AccountPage";

export const instant = false;

export default async function CustomerAccountPage({ searchParams }) {
  const params = await searchParams;
  return <AccountPage side="customer" accountKey={params?.party || ""} />;
}
