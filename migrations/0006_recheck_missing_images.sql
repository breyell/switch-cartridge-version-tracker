-- New image sources (My Nintendo Store for Switch 2 boxes, LaunchBox for gaps on both consoles):
-- look for every missing image again on the next run instead of waiting out its 30 days.
UPDATE `version_image` SET `next_check_at` = 0 WHERE `status` = 'missing';
