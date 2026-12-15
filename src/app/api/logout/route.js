export async function POST() {
  return Response.json(
    { success: true },
    {
      headers: {
        "Set-Cookie":
          "admin_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      },
    },
  );
}
