-- The e2e baseline turns the stats auto recovery off (it is on in the production config), so a life a spec sets is
-- never changed by a recovery tick; the auto recovery specs enable it for their group.
UPDATE `config` SET `value` = '0' WHERE `scope` = 'server' AND `path` IN ('autoRecovery/players/enabled', 'autoRecovery/objects/enabled');
