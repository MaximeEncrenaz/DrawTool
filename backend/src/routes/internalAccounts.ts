import crypto from "crypto";
import type express from "express";
import type { PrismaClient } from "../generated/client";

/**
 * Liste des comptes pour le tableau de bord server-control, appelé directement
 * dans le cluster (Service backend), jamais via l'ingress :
 * - désactivé (404) si INTERNAL_ACCOUNTS_TOKEN est absent ou trop court ;
 * - jeton Bearer comparé en temps constant ;
 * - toute requête passée par un proxy (X-Forwarded-For / X-Real-IP, posés par
 *   Traefik et le nginx du frontend) est refusée, même avec le bon jeton.
 * Aucun secret (hash de mot de passe, jetons) n'est renvoyé.
 */
export const MIN_INTERNAL_TOKEN_LENGTH = 32;

export const internalTokenMatches = (
  expected: string | undefined,
  authorization: string | undefined,
): boolean => {
  const secret = (expected || "").trim();
  if (secret.length < MIN_INTERNAL_TOKEN_LENGTH) return false;
  const match = /^Bearer (.+)$/.exec(authorization || "");
  if (!match) return false;
  const a = crypto.createHash("sha256").update(match[1].trim()).digest();
  const b = crypto.createHash("sha256").update(secret).digest();
  return crypto.timingSafeEqual(a, b);
};

export const registerInternalAccountsRoute = (
  app: express.Express,
  deps: { prisma: PrismaClient; getToken?: () => string | undefined },
) => {
  const getToken = deps.getToken ?? (() => process.env.INTERNAL_ACCOUNTS_TOKEN);

  app.get("/internal/accounts", async (req, res) => {
    const proxied = Boolean(req.headers["x-forwarded-for"] || req.headers["x-real-ip"]);
    if (proxied || !internalTokenMatches(getToken(), req.headers.authorization)) {
      return res.status(404).json({ error: "Not found" });
    }
    try {
      const [systemConfig, users] = await Promise.all([
        deps.prisma.systemConfig.findFirst({ select: { authEnabled: true } }),
        deps.prisma.user.findMany({
          orderBy: [{ createdAt: "asc" }],
          select: {
            id: true,
            username: true,
            email: true,
            name: true,
            role: true,
            isActive: true,
            createdAt: true,
            authIdentities: { select: { provider: true } },
            refreshTokens: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { createdAt: true },
            },
            _count: { select: { drawings: true, collections: true } },
          },
        }),
      ]);
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        authEnabled: systemConfig?.authEnabled ?? null,
        accounts: users.map((u) => ({
          id: u.id,
          name: u.name,
          username: u.username,
          email: u.email,
          role: u.role,
          active: u.isActive,
          createdAt: u.createdAt,
          // Dernière connexion ou rafraîchissement de session.
          lastSeenAt: u.refreshTokens[0]?.createdAt ?? null,
          providers: [...new Set(u.authIdentities.map((i) => i.provider))],
          stats: { drawings: u._count.drawings, collections: u._count.collections },
        })),
      });
    } catch (error) {
      console.error("Internal accounts error:", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
};
