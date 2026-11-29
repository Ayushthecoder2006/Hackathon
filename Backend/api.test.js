/*
 * API tests for Before It Breaks.
 *
 * These tests act like a frontend calling the backend. They send requests
 * to Express and check the HTTP status, response format, and returned data.
 *
 * Start the server in one terminal with:
 *   npm start
 *
 * Then run this file from Backend in a second terminal:
 *   node --test api.test.js
 */

// test() registers a named test. Node prints its name and whether it passed.
const test = require("node:test");

// An assertion checks an expectation. If the expectation is wrong, it
// throws an error and Node marks that test as failed.
const assert = require("node:assert/strict");

/*
 * Use API_BASE_URL if it was supplied in the environment. Otherwise,
 * use the local backend on port 4000. This lets us test another server
 * address without editing this file.
 */
const baseUrl = process.env.API_BASE_URL || "http://127.0.0.1:4000";

/*
 * Send a GET request and return the parsed JSON response.
 *
 * path is the route to call, such as "/components".
 * expectedStatus defaults to 200 for a successful request.
 * Pass 404 when the test intentionally requests a missing record.
 *
 * Keeping these checks in one helper means every test checks the HTTP
 * status and JSON content type before inspecting the response body.
 */
async function getJson(path, expectedStatus = 200) {
    let response;

    try {
        // new URL() joins the route with the server address.
        // fetch() uses GET by default. The timeout limits how long we
        // wait for the server or its response body.
        response = await fetch(new URL(path, baseUrl), {
            signal: AbortSignal.timeout(5000)
        });
    } catch (error) {
        // A connection failure or timeout while waiting for the response
        // can reject fetch(). Add the route and address to help us debug it.
        // cause preserves the original error.
        throw new Error(`GET ${path} failed. Start the backend with npm start and check ${baseUrl}.`, {
            cause: error
        });
    }

    // fetch() can return an HTTP error response such as 404. We check
    // the actual status against the one this test expects.
    assert.equal(response.status, expectedStatus, `GET ${path}`);

    // Confirm that the server identifies the response as JSON. The regex
    // accepts both "application/json" and values with a charset parameter.
    // If the header is missing, "" makes the assertion fail clearly.
    assert.match(response.headers.get("content-type") || "", /^application\/json\b/);

    // Convert the response body into a JavaScript value, such as an
    // array of components or an object containing an error message.
    return response.json();
}

/*
 * These are the expected record counts for the bundled hackathon workbook.
 * Keeping them here gives us a known answer to compare with the running API.
 */
const expectedCounts = {
    components: 60,
    dependencies: 107,
    telemetry: 600,
    changes: 36,
    rules: 6
};

/*
 * Object.entries() turns the counts object into pairs such as
 * ["components", 60]. The loop registers one test for each list route.
 */
for (const [route, count] of Object.entries(expectedCounts)) {
    test(`GET /${route} returns all ${count} workbook records`, async () => {
        const records = await getJson(`/${route}`);

        // First check the shape, then check the number of records.
        // For /components, we expect an array containing 60 objects.
        assert.ok(Array.isArray(records));
        assert.equal(records.length, count);
    });
}

test("GET /validate reports a valid workbook", async () => {
    const result = await getJson("/validate");

    // The validator should report success, no error messages, and the
    // correct count for each sheet. deepEqual checks the values inside
    // the arrays and objects.
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.counts, expectedCounts);
});

test("GET /components applies domain, type, and criticality filters together", async () => {
    // Fetch the full list first. Use S001 to pick a combination of
    // filter values that we know exists in the workbook.
    const components = await getJson("/components");
    const component = components.find(row => row.component_id === "S001");
    assert.ok(component);

    // URLSearchParams turns the values into a query string and encodes
    // characters such as the space in "Tier 1".
    const { domain, type, criticality } = component;
    const query = new URLSearchParams({ domain, type, criticality });

    // Work out the expected result from the full list. Every matching
    // component must pass all three checks because we use &&.
    const expected = components.filter(row =>
        row.domain === domain && row.type === type && row.criticality === criticality
    );

    // Confirm this is a meaningful filter test. At least one record
    // should match, and at least one should be removed.
    assert.ok(expected.length > 0 && expected.length < components.length);

    // Compare the actual filtered response with the expected list.
    assert.deepEqual(await getJson(`/components?${query}`), expected);

    // A valid query with no matching records should return an empty
    // array with status 200.
    const unmatched = new URLSearchParams({ domain: "__unknown_domain__" });
    assert.deepEqual(await getJson(`/components?${unmatched}`), []);
});

test("GET /components/S001 returns the identity gateway", async () => {
    const component = await getJson("/components/S001");

    // Check that a lookup by ID returns the expected component.
    assert.equal(component.component_id, "S001");
    assert.equal(component.name, "identity-gateway");
});

test("dependency and consumer endpoints return edge L060 in the correct direction", async () => {
    /*
     * S033 uses an event from S036.
     *
     * /components/S033/dependencies asks what S033 relies on.
     * /components/S036/consumers asks who relies on S036.
     *
     * Both routes should return the same edge, L060.
     */
    const dependencies = await getJson("/components/S033/dependencies");
    const consumers = await getJson("/components/S036/consumers");

    // Check that every returned row uses the requested component in
    // the correct role for that endpoint.
    assert.ok(dependencies.every(edge => edge.consumer_id === "S033"));
    assert.ok(consumers.every(edge => edge.provider_id === "S036"));

    // Specifically require L060. This also catches an empty result,
    // since every() by itself returns true for an empty array.
    const edge = dependencies.find(row => row.edge_id === "L060");
    assert.ok(edge);
    assert.equal(edge.provider_id, "S036");
    assert.equal(edge.consumer_id, "S033");

    // Check that both endpoints returned identical data for this edge.
    assert.deepEqual(consumers.find(row => row.edge_id === "L060"), edge);
});

test("GET /changes/CH001/mitigation recommends testing event delivery for S033", async () => {
    const result = await getJson("/changes/CH001/mitigation");

    // CH001 is the practice case where S036 becomes unavailable.
    // Check the response describes that change and includes one recommendation.
    assert.equal(result.change_id, "CH001");
    assert.equal(result.component_id, "S036");
    assert.equal(result.change_type, "Unavailable");
    assert.equal(result.recommendations.length, 1);

    // Read the first recommendation and check that it points to the
    // expected consumer, dependency edge, and contract type.
    const [recommendation] = result.recommendations;
    assert.equal(recommendation.consumer_id, "S033");
    assert.equal(recommendation.edge_id, "L060");
    assert.equal(recommendation.contract_type, "Event");

    // some() checks that at least one step mentions events.
    // The i flag makes the search case-insensitive. We can reword
    // the recommendation while keeping this check meaningful.
    assert.ok(recommendation.steps.some(step => /event/i.test(step)));
});

/*
 * These tests deliberately request IDs that don't exist. Each route
 * should return HTTP 404 and a JSON message the frontend can display.
 */
for (const path of [
    "/components/DOES-NOT-EXIST",
    "/components/DOES-NOT-EXIST/dependencies",
    "/components/DOES-NOT-EXIST/consumers",
    "/changes/DOES-NOT-EXIST/mitigation"
]) {
    test(`GET ${path} returns 404 with a JSON error`, async () => {
        // Passing 404 tells the helper that this is the expected status.
        const body = await getJson(path, 404);

        // The changes route reports a missing change. The other routes
        // report a missing component.
        const expectedMessage = path.startsWith("/changes") ? "Change not found" : "Component not found";
        assert.equal(body.msg, expectedMessage);
    });
}