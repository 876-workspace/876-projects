CREATE TABLE `session` (`id` text PRIMARY KEY NOT NULL);
CREATE TABLE `todo` (
  `session_id` text NOT NULL,
  `content` text NOT NULL,
  `status` text NOT NULL,
  `priority` text NOT NULL,
  `position` integer NOT NULL,
  `time_created` integer NOT NULL,
  `time_updated` integer NOT NULL,
  CONSTRAINT `todo_pk` PRIMARY KEY(`session_id`, `position`),
  CONSTRAINT `fk_todo_session_id_session_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON DELETE CASCADE
);
INSERT INTO `session` VALUES ('ses_example');
INSERT INTO `todo` VALUES
  ('ses_example', 'Read the order module', 'completed', 'medium', 0, 1798891200000, 1798891260000),
  ('ses_example', 'Add the filter', 'in_progress', 'high', 1, 1798891200000, 1798891260000),
  ('ses_example', 'Run the tests', 'pending', 'medium', 2, 1798891200000, 1798891260000);
