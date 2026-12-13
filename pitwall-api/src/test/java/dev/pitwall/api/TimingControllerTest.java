package dev.pitwall.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(TimingController.class)
@Import(LiveTiming.class)
class TimingControllerTest {

    @Autowired
    MockMvc mvc;

    @Test
    void theWholeGridIsClassified() throws Exception {
        mvc.perform(get("/api/standings?laps=5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(20))
                .andExpect(jsonPath("$[0].position").value(1))
                .andExpect(jsonPath("$[0].laps").value(5));
    }

    @Test
    void anUnknownCarIsNotFound() throws Exception {
        mvc.perform(get("/api/cars/99")).andExpect(status().isNotFound());
    }
}
