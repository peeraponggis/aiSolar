def helper():
    return 1


def compute():
    return helper()


class Engine:
    def go(self):
        self.stop()
        return compute()

    def stop(self):
        return None
