# Reasons for failed workers

In progress. The cause in the Brief is confirmed in the code: `endpointFromServer` returns null for `unix://`, and `failedLaunch` drops the error that follows.
