CREATE TABLE "AdminSignupRequest" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminSignupRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminSignupRequest_email_key" ON "AdminSignupRequest"("email");
