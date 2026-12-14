resource "aws_security_group" "public_api_sg" {
  name = "public-api-sg"
  ingress {
    from_port   = 443
    to_port     = 443
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_instance" "orders_db" {
  port = 5432
}
