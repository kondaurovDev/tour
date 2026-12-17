CREATE TYPE "public"."bet_status" AS ENUM('settled', 'rolled_back');--> statement-breakpoint
CREATE TABLE "bets" (
	"bet_id" text PRIMARY KEY NOT NULL,
	"player_id" text NOT NULL,
	"currency" text NOT NULL,
	"stake" numeric NOT NULL,
	"win_amount" numeric NOT NULL,
	"settled_at" timestamp with time zone NOT NULL,
	"status" "bet_status" NOT NULL,
	"points" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_scores" (
	"player_id" text PRIMARY KEY NOT NULL,
	"points" bigint NOT NULL,
	"last_scored_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bets_player_id_idx" ON "bets" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "player_scores_rank_idx" ON "player_scores" USING btree ("points" DESC NULLS LAST,"last_scored_at","player_id");