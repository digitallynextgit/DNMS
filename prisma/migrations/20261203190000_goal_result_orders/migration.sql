-- Orders beside units on a goal result (a trio pack in one order = 3 units, 1 order). Null = not given.
ALTER TABLE "project_goal_results" ADD COLUMN "orders" INTEGER;
